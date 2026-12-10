// usage-store.js against a real Postgres (own schema); skipped without TEST_DATABASE_URL, e.g.
// TEST_DATABASE_URL=postgres://postgres:pg@127.0.0.1:55433/postgres
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const url = process.env.TEST_DATABASE_URL;
const skip = !url;
const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";

test("usage-store: atomic per-attempt budget", { skip }, async (t) => {
  const { Pool } = require(require.resolve("pg", { paths: [require.resolve("@jobportal/service-kit")] }));
  const usage = require("../src/cv-studio/usage-store");
  const schema = `cvs_${crypto.randomBytes(6).toString("hex")}`;
  const pool = new Pool({ connectionString: url, max: 12, options: `-c search_path=${schema}` });
  const admin = new Pool({ connectionString: url, max: 1 });
  await admin.query(`CREATE SCHEMA ${schema}`);
  t.after(async () => { await pool.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end(); });
  // Applied twice: the migration is rerunnable.
  const sql = fs.readFileSync(path.join(__dirname, "../migrations/004_cv_studio_usage.sql"), "utf8");
  await pool.query(sql);
  await pool.query(sql);

  await t.test("counts attempts and stops at the limit", async () => {
    assert.equal(await usage.usedToday(pool, USER), 0);
    assert.equal(await usage.take(pool, USER, 2), true);
    assert.equal(await usage.take(pool, USER, 2), true);
    assert.equal(await usage.take(pool, USER, 2), false);
    assert.equal(await usage.usedToday(pool, USER), 2);
    assert.equal(await usage.usedToday(pool, OTHER), 0);
  });

  await t.test("30 concurrent attempts against a limit of 7 spend exactly 7", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => usage.take(pool, OTHER, 7)));
    assert.equal(results.filter(Boolean).length, 7);
    assert.equal(await usage.usedToday(pool, OTHER), 7);
  });

  await t.test("refund gives one back and never goes below zero; a zero limit spends nothing", async () => {
    await usage.refund(pool, OTHER);
    assert.equal(await usage.usedToday(pool, OTHER), 6);
    assert.equal(await usage.take(pool, OTHER, 7), true);
    const fresh = "55555555-5555-4555-8555-555555555555";
    await usage.refund(pool, fresh);
    assert.equal(await usage.usedToday(pool, fresh), 0);
    assert.equal(await usage.take(pool, fresh, 0), false);
    assert.equal(await usage.usedToday(pool, fresh), 0);
  });
});
