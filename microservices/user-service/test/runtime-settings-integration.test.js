// The runtime routes next to their neighbours (spec 021): the legacy settings routes keep ignoring the dotted keys, and what an
// admin saves is what the REAL reader of another service loads from the internal endpoint.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");
const { createRuntimeSettings } = require("@jobportal/service-kit");

const put = (app, changes) => app.call("PUT", "/settings/runtime", { body: { changes } });
const reset = (app, keys) => app.call("POST", "/settings/runtime/reset", { body: { keys } });

test("legacy routes: a saved runtime key never shows up in GET /settings and survives the legacy reset", async () => {
  const pool = fakeSettingsPool({ general: { value: { siteName: "HireReady" }, version: 1 } });
  const app = await startApp(pool);
  try {
    assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 40, version: 0 }])).status, 200);
    assert.deepEqual((await (await app.call("GET", "/settings")).json()).data, { general: { siteName: "HireReady" } });
    assert.equal((await app.call("POST", "/settings/reset")).status, 200);
    assert.deepEqual([...pool.rows.keys()], ["cv_studio.daily_limit"], "the legacy tab is gone, the runtime row stays");
    assert.equal((await app.call("PUT", "/settings", { body: { "cv_studio.daily_limit": 1 } })).status, 400);
  } finally { await app.stop(); }
});

test("end to end: a value saved here is what the real reader of another service loads, and reset hands it back to env", async () => {
  const app = await startApp(fakeSettingsPool(), { env: {} });
  try {
    assert.equal((await put(app, [{ key: "cv_studio.daily_limit", value: 2, version: 0 }, { key: "cv_studio.hints.enabled", value: true, version: 0 }])).status, 200);
    const reader = createRuntimeSettings({ env: { CV_STUDIO_DAILY_LIMIT: "35" }, baseUrl: app.base, token: "svc-token" });
    assert.equal(await reader.refresh(), true);
    assert.deepEqual([reader.get("cv_studio.daily_limit"), reader.describe("cv_studio.daily_limit").source], [2, "ui"]);
    assert.equal(reader.describe("cv_studio.hints.enabled").source, "parent", "saved on, but cv_studio.enabled is off: the parent rule applies in the reader");

    await reset(app, ["cv_studio.daily_limit"]);
    await reader.refresh();
    assert.deepEqual([reader.get("cv_studio.daily_limit"), reader.describe("cv_studio.daily_limit").source], [35, "env"]);
  } finally { await app.stop(); }
});
