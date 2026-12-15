// Same routes on a REAL Postgres (needs TEST_DATABASE_URL; skipped otherwise): migration 002 applies (twice), the dot filter
// works as SQL, version defaults to 1, the history table accepts a row, and the real reader loads what the table holds.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { startApp } = require("../test-support/settings-app");
const { createRuntimeSettings } = require("@jobportal/service-kit");

const url = process.env.TEST_DATABASE_URL;
const MIGRATIONS = path.join(__dirname, "../migrations");

async function createSchema() {
  const { Pool } = require(require.resolve("pg", { paths: [require.resolve("@jobportal/service-kit")] }));
  const schema = `us_${crypto.randomBytes(6).toString("hex")}`;
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query("CREATE EXTENSION IF NOT EXISTS pgcrypto");
  await admin.query(`CREATE SCHEMA ${schema}`);
  const pool = new Pool({ connectionString: url, max: 4, options: `-c search_path=${schema},public` });
  await pool.query(fs.readFileSync(path.join(MIGRATIONS, "001_users.sql"), "utf8").replace(/CREATE EXTENSION[^;]*;/, ""));
  const runtime = fs.readFileSync(path.join(MIGRATIONS, "002_runtime_settings.sql"), "utf8");
  await pool.query(runtime);
  await pool.query(runtime); // rerunnable
  return { pool, drop: async () => { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); } };
}

test("migration 002 + settings routes on Postgres", { skip: !url && "TEST_DATABASE_URL not set" }, async () => {
  const { pool, drop } = await createSchema();
  const app = await startApp(pool);
  const internal = { as: null, headers: { "x-internal-service-token": "svc-token" } };
  try {
    assert.equal((await app.call("PUT", "/settings", { body: { general: { siteName: "X" } } })).status, 200);
    await pool.query(`INSERT INTO system_settings(category,value,version) VALUES ('cv_studio.daily_limit','{"v":40}',3), ('cv_studio.enabled','{"v":false}',1), ('interview.helper_daily_limit','{"v":0}',1)`);
    assert.equal((await pool.query("SELECT version FROM system_settings WHERE category='general'")).rows[0].version, 1, "new column defaults to 1");

    assert.deepEqual((await (await app.call("GET", "/settings")).json()).data, { general: { siteName: "X" } });
    assert.equal((await app.call("PUT", "/settings", { body: { "cv_studio.daily_limit": 1 } })).status, 400);
    assert.equal((await pool.query("SELECT value FROM system_settings WHERE category='cv_studio.daily_limit'")).rows[0].value.v, 40);

    const { values } = await (await app.call("GET", "/internal/settings/runtime", internal)).json();
    assert.deepEqual(values, {
      "cv_studio.daily_limit": { value: 40, version: 3 }, "cv_studio.enabled": { value: false, version: 1 }, "interview.helper_daily_limit": { value: 0, version: 1 },
    });
    const reader = createRuntimeSettings({ env: {}, baseUrl: app.base, token: "svc-token" });
    assert.equal(await reader.refresh(), true);
    assert.deepEqual([reader.get("cv_studio.daily_limit"), reader.get("cv_studio.enabled"), reader.get("interview.helper_daily_limit")], [40, false, 0]);

    await app.call("POST", "/settings/reset/cv_studio.daily_limit");
    assert.equal((await pool.query("SELECT count(*)::int n FROM system_settings WHERE category LIKE '%.%'")).rows[0].n, 3, "legacy reset by name leaves the runtime row");
    await app.call("POST", "/settings/reset");
    const left = (await pool.query("SELECT category FROM system_settings ORDER BY category")).rows.map((row) => row.category);
    assert.deepEqual(left, ["cv_studio.daily_limit", "cv_studio.enabled", "interview.helper_daily_limit"]);

    const admin = "11111111-1111-4111-8111-111111111111";
    await pool.query(`INSERT INTO system_settings_history(key,action,old_value,new_value,changed_by,request_id) VALUES ('cv_studio.daily_limit','set',NULL,'{"v":40}',$1,'req-1')`, [admin]);
    await assert.rejects(pool.query(`INSERT INTO system_settings_history(key,action,changed_by) VALUES ('k','bogus',$1)`, [admin]), /check/i, "action is set | reset");
    await assert.rejects(pool.query(`INSERT INTO system_settings_history(key,action) VALUES ('k','set')`), /null value/i, "changed_by is required");
    const indexes = (await pool.query("SELECT indexdef FROM pg_indexes WHERE tablename='system_settings_history' AND schemaname=current_schema()")).rows.map((row) => row.indexdef);
    assert.ok(indexes.some((definition) => /\(key, changed_at DESC\)/.test(definition)));
  } finally { await app.stop(); await drop(); }
});
