// GET /settings/runtime/history (spec 021 T025-T026, SC-002): what a save, a reset and a refused save leave in the history, as the admin
// screen reads it. (How the rows are written: runtime-settings-routes.test.js; the same SQL on real Postgres: runtime-settings-routes-sql.test.js.)
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");

const ADMIN = "11111111-1111-4111-8111-111111111111"; // the id inside the test token
const stored = (value, version = 1) => ({ value: { v: value }, version });
const put = (app, changes) => app.call("PUT", "/settings/runtime", { body: { changes } });
const reset = (app, keys) => app.call("POST", "/settings/runtime/reset", { body: { keys } });
const history = async (app, query = "", options) => {
  const response = await app.call("GET", `/settings/runtime/history${query}`, options);
  return { status: response.status, body: await response.json() };
};
const names = (map) => async (ids) => new Map(ids.filter((id) => map[id]).map((id) => [id, map[id]]));
const weights = { importance_weight: { required: 3, nice_to_have: 1 }, factor: { strong: 1, weak: 0.4, missing: 0 }, group_weight: { skills: 50, experience: 20, education: 20, other: 10 } };

test("history: one save of 3 keys = 3 rows with the same request_id, values unwrapped, who and when filled in", async () => {
  const app = await startApp(fakeSettingsPool({ "cv_studio.enabled": stored(false, 4) }), { userNames: names({ [ADMIN]: "Admin An" }) });
  try {
    const save = await put(app, [
      { key: "cv_studio.enabled", value: true, version: 4 }, { key: "interview.daily_limit", value: 5, version: 0 }, { key: "scoring.defaults", value: weights, version: 0 },
    ]);
    assert.equal(save.status, 200);
    const { status, body } = await history(app);
    assert.equal(status, 200);
    const { items, pagination } = body.data;
    assert.deepEqual(items.map(({ key, action, old_value, new_value }) => [key, action, old_value, new_value]), [
      ["cv_studio.enabled", "set", false, true], ["interview.daily_limit", "set", null, 5], ["scoring.defaults", "set", null, weights],
    ]);
    assert.equal(new Set(items.map((item) => item.request_id)).size, 1);
    assert.ok(items[0].request_id);
    assert.ok(items.every((item) => item.changed_by.id === ADMIN && item.changed_by.name === "Admin An" && !Number.isNaN(Date.parse(item.changed_at)) && item.id));
    assert.deepEqual(pagination, { currentPage: 1, totalPages: 1, total: 3, limit: 20, hasNext: false, hasPrev: false });
  } finally { await app.stop(); }
});

test("history: a reset is one row (old value, new null); a key that had no row adds none", async () => {
  const app = await startApp(fakeSettingsPool({ "cv_studio.daily_limit": stored(40, 3) }), { userNames: names({}) });
  try {
    assert.equal((await reset(app, ["cv_studio.daily_limit", "interview.daily_limit"])).status, 200);
    const { items } = (await history(app)).body.data;
    assert.equal(items.length, 1);
    assert.deepEqual([items[0].key, items[0].action, items[0].old_value, items[0].new_value], ["cv_studio.daily_limit", "reset", 40, null]);

    await reset(app, ["cv_studio.daily_limit"]); // the row is gone: nothing to reset, nothing written
    assert.equal((await history(app)).body.data.pagination.total, 1);
  } finally { await app.stop(); }
});

test("history: a refused save (400 and 409) leaves no row", async () => {
  const app = await startApp(fakeSettingsPool({ "cv_studio.daily_limit": stored(40, 3) }), { userNames: names({}) });
  try {
    assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 41, version: 3 }, { key: "interview.daily_limit", value: -5, version: 0 }])).status, 400);
    assert.equal((await put(app, [{ key: "interview.daily_limit", value: 5, version: 0 }, { key: "cv_studio.daily_limit", value: 41, version: 2 }])).status, 409);
    const { status, body } = await history(app);
    assert.equal(status, 200);
    assert.deepEqual(body.data.items, []);
    assert.deepEqual(body.data.pagination, { currentPage: 1, totalPages: 1, total: 0, limit: 20, hasNext: false, hasPrev: false });
  } finally { await app.stop(); }
});

test("history: newest save first, ?key= filters, page and limit slice the same order", async () => {
  const app = await startApp(fakeSettingsPool(), { userNames: names({}) });
  try {
    await put(app, [{ key: "cv_studio.daily_limit", value: 10, version: 0 }]);
    await put(app, [{ key: "interview.daily_limit", value: 1, version: 0 }]);
    await put(app, [{ key: "cv_studio.daily_limit", value: 20, version: 1 }]);
    await put(app, [{ key: "cv_studio.daily_limit", value: 30, version: 2 }]);

    const all = (await history(app)).body.data.items;
    assert.deepEqual(all.map((item) => [item.key, item.new_value]), [["cv_studio.daily_limit", 30], ["cv_studio.daily_limit", 20], ["interview.daily_limit", 1], ["cv_studio.daily_limit", 10]]);

    const first = (await history(app, "?key=cv_studio.daily_limit&limit=2&page=1")).body.data;
    assert.deepEqual(first.items.map((item) => item.new_value), [30, 20]);
    assert.deepEqual(first.pagination, { currentPage: 1, totalPages: 2, total: 3, limit: 2, hasNext: true, hasPrev: false });
    const second = (await history(app, "?key=cv_studio.daily_limit&limit=2&page=2")).body.data;
    assert.deepEqual(second.items.map((item) => [item.old_value, item.new_value]), [[null, 10]]);
    assert.deepEqual([second.pagination.hasNext, second.pagination.hasPrev], [false, true]);
    assert.deepEqual((await history(app, "?key=")).body.data.items, all, "an empty key is no filter");
    assert.equal((await history(app, "?page=9")).body.data.items.length, 0, "a page past the end is empty, not an error");
  } finally { await app.stop(); }
});

test("history: an unknown key or two ?key= is a 400", async () => {
  const pool = fakeSettingsPool();
  const app = await startApp(pool);
  try {
    const unknown = await history(app, "?key=general");
    assert.equal(unknown.status, 400);
    assert.deepEqual(unknown.body.details, [{ key: "general", reason: "unknown_key" }]);
    assert.equal((await history(app, "?key=interview.daily_limit&key=cv_studio.daily_limit")).status, 400);
    assert.equal(pool.calls.length, 0);
  } finally { await app.stop(); }
});

test("history: admin only; employer, jobseeker, anonymous get no rows and no query runs", async () => {
  const pool = fakeSettingsPool({ "cv_studio.daily_limit": stored(40) });
  const app = await startApp(pool);
  try {
    for (const as of [null, "employer", "jobseeker"]) assert.equal((await history(app, "", { as })).status, as === null ? 401 : 403);
    assert.equal(pool.calls.length, 0);
  } finally { await app.stop(); }
});

test("history: names are asked once per distinct admin; a failing or missing lookup leaves name null and the id", async () => {
  const OTHER = "22222222-2222-4222-8222-222222222222";
  const pool = fakeSettingsPool();
  const asked = [];
  const app = await startApp(pool, { userNames: async (ids) => { asked.push(ids); throw new Error("identity-service is down"); } });
  try {
    await put(app, [{ key: "cv_studio.daily_limit", value: 10, version: 0 }, { key: "interview.daily_limit", value: 2, version: 0 }]);
    pool.history.push({ ...pool.history[0], id: 99, changed_by: OTHER });
    const { status, body } = await history(app);
    assert.equal(status, 200, "a failed lookup is not a failed history");
    assert.deepEqual(asked.map((ids) => ids.sort()), [[ADMIN, OTHER]]);
    assert.deepEqual(body.data.items.map((item) => item.changed_by).sort((a, b) => a.id.localeCompare(b.id)), [{ id: ADMIN, name: null }, { id: ADMIN, name: null }, { id: OTHER, name: null }]);
  } finally { await app.stop(); }

  const bare = await startApp(fakeSettingsPool({ "cv_studio.daily_limit": stored(40) })); // no resolver at all
  try {
    await put(bare, [{ key: "cv_studio.daily_limit", value: 41, version: 1 }]);
    assert.deepEqual((await history(bare)).body.data.items[0].changed_by, { id: ADMIN, name: null });
  } finally { await bare.stop(); }
});
