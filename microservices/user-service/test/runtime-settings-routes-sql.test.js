// The save / reset transaction on a REAL Postgres (needs TEST_DATABASE_URL; skipped otherwise): rows, version, history, the
// rollback when one statement of a multi-key save fails, and two admins saving the same key at the same moment.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { url, createSchema } = require("../test-support/postgres-schema");
const { getDefinition, defaultOf } = require("@jobportal/service-kit");

const skip = !url && "TEST_DATABASE_URL not set";
const put = (app, changes) => app.call("PUT", "/settings/runtime", { body: { changes } });
const runtimeRows = async (pool) => (await pool.query("SELECT category, value, version FROM system_settings WHERE category LIKE '%.%' ORDER BY category")).rows;
const history = async (pool) => (await pool.query("SELECT key, action, old_value, new_value, request_id FROM system_settings_history ORDER BY id")).rows;

async function withApp(run) {
  const { pool, drop } = await createSchema();
  const app = await startApp(pool);
  try { await run({ pool, app }); } finally { await app.stop(); await drop(); }
}

test("save: rows get version 1, history rows share one request_id, the next save bumps the version", { skip }, () => withApp(async ({ pool, app }) => {
  const statuses = defaultOf(getDefinition("applications.status_options"));
  statuses[1].label_vi = "Đang rà soát";
  const response = await put(app, [
    { key: "cv_studio.daily_limit", value: 40, version: 0 }, { key: "screening.enabled", value: true, version: 0 }, { key: "applications.status_options", value: statuses, version: 0 },
  ]);
  assert.equal(response.status, 200);
  const rows = await runtimeRows(pool);
  assert.deepEqual(rows.map((row) => [row.category, row.version]), [["applications.status_options", 1], ["cv_studio.daily_limit", 1], ["screening.enabled", 1]]);
  assert.deepEqual(rows[0].value, { v: statuses }, "nesting survives the jsonb round trip");
  const first = await history(pool);
  assert.equal(first.length, 3);
  assert.equal(new Set(first.map((entry) => entry.request_id)).size, 1);
  assert.ok(first.every((entry) => entry.action === "set" && entry.old_value === null));

  assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 0, version: 1 }])).status, 200);
  assert.deepEqual((await runtimeRows(pool)).find((row) => row.category === "cv_studio.daily_limit"), { category: "cv_studio.daily_limit", value: { v: 0 }, version: 2 });
  const last = (await history(pool)).at(-1);
  assert.deepEqual([last.old_value, last.new_value], [{ v: 40 }, { v: 0 }]);
  assert.notEqual(last.request_id, first[0].request_id);
}));

test("save: a stale key makes the whole save a 409 and the table stays as it was", { skip }, () => withApp(async ({ pool, app }) => {
  await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }]);
  const before = { rows: await runtimeRows(pool), history: await history(pool) };
  const response = await put(app, [{ key: "interview.daily_limit", value: 5, version: 0 }, { key: "cv_studio.daily_limit", value: 41, version: 0 }]);
  assert.equal(response.status, 409);
  assert.deepEqual((await response.json()).details, [{ key: "cv_studio.daily_limit", current_version: 1 }]);
  assert.deepEqual({ rows: await runtimeRows(pool), history: await history(pool) }, before);
}));

test("save: a statement that fails in the middle rolls the earlier keys of the same save back", { skip }, () => withApp(async ({ pool, app }) => {
  await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }]);
  const before = { rows: await runtimeRows(pool), history: await history(pool) };
  await pool.query("ALTER TABLE system_settings_history ADD CONSTRAINT refuse_screening CHECK (key <> 'screening.enabled')");
  const response = await put(app, [{ key: "cv_studio.daily_limit", value: 41, version: 1 }, { key: "interview.daily_limit", value: 5, version: 0 }, { key: "screening.enabled", value: true, version: 0 }]);
  assert.equal(response.status, 500);
  assert.deepEqual({ rows: await runtimeRows(pool), history: await history(pool) }, before, "no row, no version bump, no history");
  await pool.query("ALTER TABLE system_settings_history DROP CONSTRAINT refuse_screening");
  assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 41, version: 1 }])).status, 200, "the pool is healthy afterwards (connection released)");
}));

test("save: two admins saving the same key at once: one wins, the other gets a 409, one history row", { skip }, () => withApp(async ({ pool, app }) => {
  const fresh = await Promise.all([put(app, [{ key: "interview.daily_limit", value: 4, version: 0 }]), put(app, [{ key: "interview.daily_limit", value: 5, version: 0 }])]);
  assert.deepEqual(fresh.map((response) => response.status).sort(), [200, 409], "no row yet: both send version 0");
  assert.equal((await runtimeRows(pool))[0].version, 1);
  const existing = await Promise.all([put(app, [{ key: "interview.daily_limit", value: 6, version: 1 }]), put(app, [{ key: "interview.daily_limit", value: 7, version: 1 }])]);
  assert.deepEqual(existing.map((response) => response.status).sort(), [200, 409]);
  assert.equal((await runtimeRows(pool))[0].version, 2);
  assert.equal((await history(pool)).length, 2, "only the winners are in the history");
}));

test("reset: the row is deleted and history records the old value; a key without a row adds nothing", { skip }, () => withApp(async ({ pool, app }) => {
  await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }, { key: "screening.enabled", value: true, version: 0 }]);
  const response = await app.call("POST", "/settings/runtime/reset", { body: { keys: ["cv_studio.daily_limit", "interview.daily_limit"] } });
  assert.equal(response.status, 200);
  assert.deepEqual((await runtimeRows(pool)).map((row) => row.category), ["screening.enabled"]);
  const resets = (await history(pool)).filter((entry) => entry.action === "reset");
  assert.deepEqual(resets.map((entry) => [entry.key, entry.old_value, entry.new_value]), [["cv_studio.daily_limit", { v: 40 }, null]]);
  const after = await (await app.call("GET", "/settings/runtime")).json();
  assert.deepEqual(after.data.items.find((item) => item.key === "cv_studio.daily_limit").version, 0);
}));

test("history endpoint: the real query returns the save newest first, one request_id, unwrapped values, bigint id as a string, filter and paging", { skip }, () => withApp(async ({ app }) => {
  await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }, { key: "screening.enabled", value: true, version: 0 }]);
  await put(app, [{ key: "cv_studio.daily_limit", value: 41, version: 1 }]);
  await app.call("POST", "/settings/runtime/reset", { body: { keys: ["screening.enabled"] } });
  const read = async (query) => (await (await app.call("GET", `/settings/runtime/history${query}`)).json()).data;

  const all = await read("");
  assert.deepEqual(all.items.map((item) => [item.key, item.action, item.old_value, item.new_value]), [
    ["screening.enabled", "reset", true, null], ["cv_studio.daily_limit", "set", 40, 41], ["cv_studio.daily_limit", "set", null, 40], ["screening.enabled", "set", null, true],
  ]);
  assert.equal(typeof all.items[0].id, "string");
  assert.equal(all.items[2].request_id, all.items[3].request_id, "the two keys of the first save share their request_id");
  assert.deepEqual(all.pagination, { currentPage: 1, totalPages: 1, total: 4, limit: 20, hasNext: false, hasPrev: false });

  const filtered = await read("?key=cv_studio.daily_limit&limit=1&page=2");
  assert.deepEqual(filtered.items.map((item) => item.new_value), [40]);
  assert.deepEqual([filtered.pagination.total, filtered.pagination.totalPages, filtered.pagination.hasPrev], [2, 2, true]);
}));
