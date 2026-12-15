// settings-routes.js (spec 021 T009/T010): the legacy routes see only dot-free categories, a dotted key cannot be written
// through the legacy PUT, and the internal endpoint feeds the REAL runtime reader end to end (path, token, shape).
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { createRuntimeSettings } = require("@jobportal/service-kit");

// Stands in for pg: a table of rows plus the five statements of settings-routes.js. It applies the dot filter only when the
// SQL text asks for it, so a route that forgets `category NOT LIKE '%.%'` is caught.
function fakePool(initial = {}) {
  const rows = new Map(Object.entries(initial)); // category -> { value, version }
  const calls = [];
  const legacyOnly = (sql) => sql.includes("category NOT LIKE '%.%'");
  const visible = (sql) => [...rows].filter(([category]) => !legacyOnly(sql) || !category.includes("."));
  return {
    rows, calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (/^SELECT category,value FROM system_settings/.test(sql)) return { rows: visible(sql).map(([category, row]) => ({ category, value: row.value })) };
      if (/^SELECT category,value,version FROM system_settings WHERE category LIKE/.test(sql)) {
        return { rows: [...rows].filter(([category]) => category.includes(".")).map(([category, row]) => ({ category, ...row })) };
      }
      if (/^INSERT INTO system_settings/.test(sql)) { rows.set(params[0], { value: JSON.parse(params[1]), version: 1 }); return { rowCount: 1 }; }
      if (/^DELETE FROM system_settings/.test(sql)) {
        for (const [category] of visible(sql)) if (!sql.includes("category=$1") || category === params[0]) rows.delete(category);
        return { rowCount: 1 };
      }
      throw new Error(`unexpected SQL: ${sql}`);
    },
  };
}

const legacy = { general: { value: { siteName: "HireReady" } }, security: { value: { minPassword: 8 } } };
const runtime = (value, version = 1) => ({ value: { v: value }, version });

test("GET /settings: only the dot-free (legacy tab) rows, admin only", async () => {
  const pool = fakePool({ ...legacy, "cv_studio.daily_limit": runtime(40) });
  const app = await startApp(pool);
  try {
    const response = await app.call("GET", "/settings");
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { general: { siteName: "HireReady" }, security: { minPassword: 8 } });
    assert.equal((await app.call("GET", "/settings", { as: null })).status, 401);
    assert.equal((await app.call("GET", "/settings", { as: "employer" })).status, 403);
    assert.equal((await app.call("GET", "/settings", { as: "jobseeker" })).status, 403);
  } finally { await app.stop(); }
});

test("PUT /settings: a legacy tab is saved as before", async () => {
  const pool = fakePool();
  const app = await startApp(pool);
  try {
    const response = await app.call("PUT", "/settings", { body: { general: { siteName: "X" } } });
    assert.equal(response.status, 200);
    assert.deepEqual(pool.rows.get("general").value, { siteName: "X" });
  } finally { await app.stop(); }
});

test("PUT /settings: any key with a dot -> 400 and nothing is written, even next to valid legacy keys", async () => {
  const pool = fakePool({ "cv_studio.daily_limit": runtime(40) });
  const app = await startApp(pool);
  try {
    for (const body of [{ "cv_studio.daily_limit": 9999 }, { general: { siteName: "X" }, "cv_studio.daily_limit": 1, "screening.enabled": true }]) {
      const response = await app.call("PUT", "/settings", { body });
      assert.equal(response.status, 400);
      const result = await response.json();
      assert.equal(result.code, "invalid_setting");
      assert.ok(result.details.some((detail) => detail.key === "cv_studio.daily_limit"));
      assert.equal(pool.calls.length, 0, "no query at all: the check runs before the first write");
    }
    assert.deepEqual([...pool.rows.keys()], ["cv_studio.daily_limit"]);
    assert.equal(pool.rows.get("cv_studio.daily_limit").value.v, 40);
  } finally { await app.stop(); }
});

test("POST /settings/reset: deletes the legacy rows and leaves the runtime rows", async () => {
  const pool = fakePool({ ...legacy, "cv_studio.daily_limit": runtime(40), "screening.enabled": runtime(true) });
  const app = await startApp(pool);
  try {
    assert.equal((await app.call("POST", "/settings/reset")).status, 200);
    assert.deepEqual([...pool.rows.keys()].sort(), ["cv_studio.daily_limit", "screening.enabled"]);
    assert.equal((await app.call("POST", "/settings/reset", { as: "employer" })).status, 403);
  } finally { await app.stop(); }
});

test("POST /settings/reset/:category: a legacy tab goes, a dotted key named in the path does not", async () => {
  const pool = fakePool({ ...legacy, "cv_studio.daily_limit": runtime(40) });
  const app = await startApp(pool);
  try {
    assert.equal((await app.call("POST", "/settings/reset/general")).status, 200);
    assert.deepEqual([...pool.rows.keys()].sort(), ["cv_studio.daily_limit", "security"]);
    assert.equal((await app.call("POST", "/settings/reset/cv_studio.daily_limit")).status, 200);
    assert.ok(pool.rows.has("cv_studio.daily_limit"), "the runtime row survives the legacy reset route");
    const dotted = pool.calls.filter((call) => call.params[0] === "cv_studio.daily_limit");
    assert.equal(dotted.length, 1);
    assert.match(dotted[0].sql, /category NOT LIKE '%\.%'/);
  } finally { await app.stop(); }
});

test("GET /internal/settings/runtime: internal token only; { values: { key: { value, version } }, at }", async () => {
  const pool = fakePool({
    ...legacy, "cv_studio.daily_limit": runtime(40, 3), "cv_studio.enabled": runtime(false, 2), "interview.helper_daily_limit": runtime(0),
    "scoring.defaults": runtime({ factor: { strong: 1 } }, 5), "broken.row": { value: { nope: 1 }, version: 1 },
  });
  const app = await startApp(pool);
  try {
    assert.equal((await app.call("GET", "/internal/settings/runtime", { as: null })).status, 401);
    assert.equal((await app.call("GET", "/internal/settings/runtime", { as: "admin" })).status, 401, "a JWT is not the service credential");
    assert.equal((await app.call("GET", "/internal/settings/runtime", { as: null, headers: { "x-internal-service-token": "wrong" } })).status, 401);
    const response = await app.call("GET", "/internal/settings/runtime", { as: null, headers: { "x-internal-service-token": "svc-token" } });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.deepEqual(body.values, {
      "cv_studio.daily_limit": { value: 40, version: 3 },
      "cv_studio.enabled": { value: false, version: 2 },
      "interview.helper_daily_limit": { value: 0, version: 1 },
      "scoring.defaults": { value: { factor: { strong: 1 } }, version: 5 },
    });
    assert.ok(!Number.isNaN(Date.parse(body.at)));
  } finally { await app.stop(); }
});

test("empty store: the endpoint answers { values: {} }", async () => {
  const app = await startApp(fakePool(legacy));
  try {
    const response = await app.call("GET", "/internal/settings/runtime", { as: null, headers: { "x-internal-service-token": "svc-token" } });
    assert.deepEqual((await response.json()).values, {});
  } finally { await app.stop(); }
});

test("end to end: the real reader loads from the real route (path, token, shape) and applies the value", async () => {
  const pool = fakePool({ "cv_studio.daily_limit": runtime(40, 3), "cv_studio.enabled": runtime(true, 1), "cv_studio.jd.enabled": runtime(false, 1), "interview.helper_daily_limit": runtime(0, 1) });
  const app = await startApp(pool);
  try {
    const reader = createRuntimeSettings({ env: { CV_STUDIO_JD_ENABLED: "true", CV_STUDIO_DAILY_LIMIT: "35" }, baseUrl: app.base, token: "svc-token" });
    assert.equal(reader.get("cv_studio.daily_limit"), 35, "before the first load: env");
    assert.equal(await reader.refresh(), true);
    assert.equal(reader.get("cv_studio.daily_limit"), 40);
    assert.equal(reader.get("cv_studio.enabled"), true);
    assert.equal(reader.get("cv_studio.jd.enabled"), false, "UI false beats env true");
    assert.equal(reader.get("interview.helper_daily_limit"), 0);
    assert.deepEqual(reader.describe("cv_studio.daily_limit"), { value: 40, source: "ui" });

    const stranger = createRuntimeSettings({ env: {}, baseUrl: app.base, token: "not-the-token" });
    assert.equal(await stranger.refresh(), false, "a wrong token is a failed load, the defaults stay");
    assert.equal(stranger.get("cv_studio.daily_limit"), 30);
  } finally { await app.stop(); }
});
