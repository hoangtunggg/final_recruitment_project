// PUT /settings/runtime and POST /settings/runtime/reset (spec 021 T013-T015): admin only, a rejected request writes nothing,
// a stale version is a 409, a multi-key save is all or nothing, every change leaves history rows that share one request_id.
// (Legacy routes and the reader of the other services: runtime-settings-integration.test.js.)
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");
const { getDefinition, defaultOf } = require("@jobportal/service-kit");

const ADMIN = "11111111-1111-4111-8111-111111111111"; // the id inside the test token
const stored = (value, version = 1) => ({ value: { v: value }, version });
const put = (app, changes, options) => app.call("PUT", "/settings/runtime", { body: { changes }, ...options });
const reset = (app, keys, options) => app.call("POST", "/settings/runtime/reset", { body: { keys }, ...options });
const untouched = (pool, before) => { assert.deepEqual([...pool.rows], before, "rows unchanged"); assert.equal(pool.history.length, 0, "no history"); };

test("PUT and reset: admin only; employer, jobseeker, anonymous change nothing", async () => {
  const pool = fakeSettingsPool({ "cv_studio.daily_limit": stored(40) });
  const app = await startApp(pool);
  try {
    for (const as of [null, "employer", "jobseeker"]) {
      const expected = as === null ? 401 : 403;
      assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 1, version: 1 }], { as })).status, expected);
      assert.equal((await reset(app, ["cv_studio.daily_limit"], { as })).status, expected);
    }
    assert.equal(pool.calls.length, 0, "the role check comes before any query");
  } finally { await app.stop(); }
});

test("PUT: a key without a row is created with version 0 -> 1; the next save needs version 1 and makes it 2; history keeps old and new", async () => {
  const pool = fakeSettingsPool();
  const app = await startApp(pool);
  try {
    const first = await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }]);
    assert.equal(first.status, 200);
    const item = (await first.json()).data.items[0];
    assert.deepEqual([item.key, item.value, item.source, item.version, item.updated_by, item.default], ["cv_studio.daily_limit", 40, "ui", 1, ADMIN, 30]);
    assert.deepEqual(pool.rows.get("cv_studio.daily_limit").value, { v: 40 });

    assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 0, version: 1 }])).status, 200, "0 is a valid limit: it blocks every new call");
    assert.equal(pool.rows.get("cv_studio.daily_limit").version, 2);
    assert.deepEqual(pool.history.map(({ key, action, old_value, new_value, changed_by }) => ({ key, action, old_value, new_value, changed_by })), [
      { key: "cv_studio.daily_limit", action: "set", old_value: null, new_value: { v: 40 }, changed_by: ADMIN },
      { key: "cv_studio.daily_limit", action: "set", old_value: { v: 40 }, new_value: { v: 0 }, changed_by: ADMIN },
    ]);
  } finally { await app.stop(); }
});

test("PUT: three keys in one save = three history rows with one request_id, a second save gets another", async () => {
  const pool = fakeSettingsPool({ "cv_studio.enabled": stored(false, 4) });
  const app = await startApp(pool);
  try {
    const changes = [
      { key: "cv_studio.enabled", value: true, version: 4 }, { key: "interview.daily_limit", value: 5, version: 0 }, { key: "screening.enabled", value: true, version: 0 },
    ];
    const response = await put(app, changes);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data.items.map((item) => [item.key, item.version]), [["cv_studio.enabled", 5], ["interview.daily_limit", 1], ["screening.enabled", 1]]);
    assert.equal(pool.history.length, 3);
    assert.equal(new Set(pool.history.map((entry) => entry.request_id)).size, 1);
    assert.ok(pool.history[0].request_id);
    assert.deepEqual(pool.history[0].old_value, { v: false });
    assert.deepEqual(pool.events, ["BEGIN", "COMMIT"], "one transaction");

    await put(app, [{ key: "interview.daily_limit", value: 6, version: 1 }]);
    assert.notEqual(pool.history[3].request_id, pool.history[0].request_id);
  } finally { await app.stop(); }
});

test("PUT: an invalid value is a 400 with the reason, nothing is queried or written, even next to valid keys", async () => {
  const before = [["cv_studio.daily_limit", stored(40, 3)]];
  const pool = fakeSettingsPool(Object.fromEntries(before));
  const app = await startApp(pool);
  const badStatuses = defaultOf(getDefinition("applications.status_options"));
  badStatuses[1].order = 1; // two statuses on place 1
  try {
    const response = await put(app, [
      { key: "cv_studio.daily_limit", value: 41, version: 3 },
      { key: "interview.daily_limit", value: -5, version: 0 }, { key: "interview.helper_daily_limit", value: 100000, version: 0 },
      { key: "screening.enabled", value: "yes", version: 0 }, { key: "cv_studio.nonsense", value: 1, version: 0 }, { key: "applications.status_options", value: badStatuses, version: 0 },
    ]);
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.code, "invalid_setting");
    assert.deepEqual(body.details.map(({ key, reason }) => [key, reason]), [
      ["interview.daily_limit", "below_min"], ["interview.helper_daily_limit", "above_max"], ["screening.enabled", "type"],
      ["cv_studio.nonsense", "unknown_key"], ["applications.status_options", "order"],
    ]);
    assert.equal(pool.calls.length, 0, "rejected before the first query");
    untouched(pool, before);
  } finally { await app.stop(); }
});

test("PUT: a body that is not { changes: [{ key, value, version }] } is a 400 invalid_request", async () => {
  const pool = fakeSettingsPool();
  const app = await startApp(pool);
  const ok = { key: "interview.daily_limit", value: 4, version: 0 };
  try {
    const bodies = [undefined, {}, { changes: [] }, { changes: "x" }, { changes: [{ ...ok, version: undefined }] }, { changes: [{ ...ok, version: -1 }] },
      { changes: [{ ...ok, version: 1.5 }] }, { changes: [{ key: ok.key, version: 0 }] }, { changes: [{ ...ok, key: 7 }] }, { changes: [ok, ok] }];
    for (const body of bodies) {
      const response = await app.call("PUT", "/settings/runtime", { body });
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal((await response.json()).code, "invalid_request");
    }
    assert.equal(pool.calls.length, 0);
  } finally { await app.stop(); }
});

test("PUT: a stale version is a 409 listing every stale key with its current version; the fresh key is not written either", async () => {
  const before = [["cv_studio.daily_limit", stored(40, 3)], ["interview.daily_limit", stored(5, 2)]];
  const pool = fakeSettingsPool(Object.fromEntries(before));
  const app = await startApp(pool);
  try {
    const response = await put(app, [
      { key: "cv_studio.daily_limit", value: 41, version: 2 }, // behind
      { key: "interview.daily_limit", value: 6, version: 2 }, // fresh
      { key: "screening.enabled", value: true, version: 7 }, // no row, so its version is 0
      { key: "interview.helper_daily_limit", value: 10, version: 0 }, // fresh (no row)
    ]);
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.code, "setting_conflict");
    assert.deepEqual(body.details, [{ key: "cv_studio.daily_limit", current_version: 3 }, { key: "screening.enabled", current_version: 0 }]);
    assert.equal(pool.events.at(-1), "ROLLBACK");
    untouched(pool, before);

    assert.equal((await put(app, [{ key: "interview.daily_limit", value: 6, version: 0 }])).status, 409, "version 0 against an existing row");
    assert.equal(pool.rows.get("interview.daily_limit").version, 2);
  } finally { await app.stop(); }
});

test("PUT: a failure in the middle of a multi-key save rolls everything back (all or nothing)", async () => {
  const before = [["cv_studio.daily_limit", stored(40, 3)]];
  const pool = fakeSettingsPool(Object.fromEntries(before));
  pool.failWhen = (sql, params) => sql.startsWith("INSERT INTO system_settings_history") && params[0] === "screening.enabled";
  const app = await startApp(pool);
  try {
    const response = await put(app, [
      { key: "cv_studio.daily_limit", value: 41, version: 3 }, { key: "interview.daily_limit", value: 5, version: 0 }, { key: "screening.enabled", value: true, version: 0 },
    ]);
    assert.equal(response.status, 500);
    assert.equal(pool.events.at(-1), "ROLLBACK");
    untouched(pool, before);
    pool.failWhen = null;
    assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 41, version: 3 }])).status, 200, "the same save works once the failure is gone");
  } finally { await app.stop(); }
});

test("reset: rows are deleted, history says reset with the old value, keys without a row write nothing", async () => {
  const pool = fakeSettingsPool({ "cv_studio.daily_limit": stored(40, 3), "screening.enabled": stored(true, 1), "interview.daily_limit": stored(5, 2) });
  const app = await startApp(pool, { env: { CV_STUDIO_DAILY_LIMIT: "35" } });
  try {
    const response = await reset(app, ["cv_studio.daily_limit", "screening.enabled", "interview.helper_daily_limit", "cv_studio.daily_limit"]);
    assert.equal(response.status, 200);
    const items = (await response.json()).data.items;
    assert.deepEqual(items.map((item) => [item.key, item.value, item.source, item.version]), [
      ["cv_studio.daily_limit", 35, "env", 0], ["screening.enabled", false, "default", 0], ["interview.helper_daily_limit", 300, "default", 0],
    ]);
    assert.deepEqual([...pool.rows.keys()], ["interview.daily_limit"], "other keys keep their row");
    assert.deepEqual(pool.history.map(({ key, action, old_value, new_value }) => [key, action, old_value, new_value]), [
      ["cv_studio.daily_limit", "reset", { v: 40 }, null], ["screening.enabled", "reset", { v: true }, null],
    ]);
    assert.equal(new Set(pool.history.map((entry) => entry.request_id)).size, 1);
  } finally { await app.stop(); }
});

test("reset: an unknown key or a malformed body is a 400 and deletes nothing", async () => {
  const before = [["cv_studio.daily_limit", stored(40, 3)]];
  const pool = fakeSettingsPool(Object.fromEntries(before));
  const app = await startApp(pool);
  try {
    const unknown = await reset(app, ["cv_studio.daily_limit", "general"]);
    assert.equal(unknown.status, 400);
    assert.deepEqual((await unknown.json()).details, [{ key: "general", reason: "unknown_key" }]);
    for (const body of [undefined, {}, { keys: [] }, { keys: "cv_studio.daily_limit" }, { keys: [1] }]) {
      assert.equal((await app.call("POST", "/settings/runtime/reset", { body })).status, 400);
    }
    assert.equal(pool.calls.length, 0);
    untouched(pool, before);
  } finally { await app.stop(); }
});

test("a save and a reset each leave one structured log line: keys, who, the request_id of the history rows", async () => {
  const pool = fakeSettingsPool();
  const lines = [];
  const app = await startApp(pool, undefined, { log: { info: (fields, message) => lines.push({ ...fields, message }) } });
  try {
    await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }, { key: "screening.enabled", value: true, version: 0 }]);
    await put(app, [{ key: "screening.enabled", value: true, version: 9 }]); // 409: nothing saved, nothing logged
    await reset(app, ["cv_studio.daily_limit", "interview.daily_limit"]);
    assert.deepEqual(lines.map(({ event, keys, changed_by: by }) => [event, keys, by]), [
      ["runtime_settings_saved", ["cv_studio.daily_limit", "screening.enabled"], ADMIN], ["runtime_settings_reset", ["cv_studio.daily_limit"], ADMIN],
    ]);
    assert.equal(lines[0].request_id, pool.history[0].request_id);
    assert.equal(lines[1].request_id, pool.history[2].request_id);
  } finally { await app.stop(); }
});
