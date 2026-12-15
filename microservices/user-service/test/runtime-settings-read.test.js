// GET /settings/runtime (spec 021 T012): every registry key with the value in force, where it comes from (ui | env | default), the
// version to send back, the default and the env value; the two ai-service flags as read-only entries.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");
const { SETTINGS_REGISTRY } = require("@jobportal/service-kit");

const row = (value, version = 1) => ({ value: { v: value }, version, updated_by: "11111111-1111-4111-8111-111111111111", updated_at: new Date("2026-12-15T05:00:00Z") });
const read = async (app) => (await (await app.call("GET", "/settings/runtime")).json()).data;
const itemOf = (data, key) => data.items.find((item) => item.key === key);

test("GET /settings/runtime: admin only", async () => {
  const app = await startApp(fakeSettingsPool());
  try {
    assert.equal((await app.call("GET", "/settings/runtime", { as: null })).status, 401);
    assert.equal((await app.call("GET", "/settings/runtime", { as: "employer" })).status, 403);
    assert.equal((await app.call("GET", "/settings/runtime", { as: "jobseeker" })).status, 403);
    assert.equal((await app.call("GET", "/settings/runtime")).status, 200);
  } finally { await app.stop(); }
});

test("GET /settings/runtime: ui beats env beats default, per key, with the version and the contract fields", async () => {
  const pool = fakeSettingsPool({ "cv_studio.daily_limit": row(40, 3), "cv_studio.jd.enabled": row(false, 2) });
  const env = { CV_STUDIO_DAILY_LIMIT: "35", CV_STUDIO_JD_ENABLED: "true", INTERVIEW_DAILY_LIMIT: "5" };
  const app = await startApp(pool, { env });
  try {
    const data = await read(app);
    assert.deepEqual(data.items.map((item) => item.key), SETTINGS_REGISTRY.map((definition) => definition.key), "every registry key, registry order");

    assert.deepEqual(itemOf(data, "cv_studio.daily_limit"), {
      key: "cv_studio.daily_limit", group: "limits", type: "int", min: 0, max: 500, parent: null,
      value: 40, source: "ui", version: 3, default: 30, env_value: 35,
      updated_by: "11111111-1111-4111-8111-111111111111", updated_at: "2026-12-15T05:00:00.000Z", editable: true,
    });
    // UI false beats env true; the parent flag is reported, not applied (the admin sees what was saved)
    assert.deepEqual([itemOf(data, "cv_studio.jd.enabled").value, itemOf(data, "cv_studio.jd.enabled").source, itemOf(data, "cv_studio.jd.enabled").parent], [false, "ui", "cv_studio.enabled"]);
    assert.deepEqual(itemOf(data, "cv_studio.jd.enabled").env_value, true);

    const fromEnv = itemOf(data, "interview.daily_limit");
    assert.deepEqual([fromEnv.value, fromEnv.source, fromEnv.version, fromEnv.env_value, fromEnv.updated_by, fromEnv.updated_at], [5, "env", 0, 5, null, null]);
    const fromDefault = itemOf(data, "interview.helper_daily_limit");
    assert.deepEqual([fromDefault.value, fromDefault.source, fromDefault.default, fromDefault.env_value], [300, "default", 300, null]);
    assert.deepEqual(itemOf(data, "cv_studio.enabled").source, "default");
  } finally { await app.stop(); }
});

test("GET /settings/runtime: env text that is not a whole number is not an env value; a row that fails the registry check is not a ui value", async () => {
  const pool = fakeSettingsPool({ "cv_studio.daily_limit": row(99999, 4), "interview.daily_limit": { value: { nope: 1 }, version: 2 } });
  const app = await startApp(pool, { env: { INTERVIEW_HELPER_DAILY_LIMIT: "many", CV_STUDIO_DAILY_LIMIT: "35" } });
  try {
    const data = await read(app);
    const broken = itemOf(data, "cv_studio.daily_limit");
    assert.deepEqual([broken.value, broken.source, broken.version], [35, "env", 4], "the reader ignores this row too; the version stays so a save can replace it");
    assert.deepEqual([itemOf(data, "interview.daily_limit").value, itemOf(data, "interview.daily_limit").source], [3, "default"]);
    assert.deepEqual([itemOf(data, "interview.helper_daily_limit").value, itemOf(data, "interview.helper_daily_limit").env_value], [300, null]);
  } finally { await app.stop(); }
});

test("GET /settings/runtime: scoring.defaults shows the registry weights as value and default, with no env value", async () => {
  const app = await startApp(fakeSettingsPool());
  try {
    const weights = itemOf(await read(app), "scoring.defaults");
    assert.equal(weights.type, "weights");
    assert.equal(weights.value.group_weight.skills, 60);
    assert.deepEqual(weights.value, weights.default);
    assert.equal(weights.env_value, null);
  } finally { await app.stop(); }
});

test("GET /settings/runtime: the two ai-service flags are read-only entries read like ai-service reads them", async () => {
  const app = await startApp(fakeSettingsPool(), { env: { ROADMAP_AGENT_ENABLED: " TRUE ", RAG_TEXTBOOK_ENABLED: "false" } });
  try {
    assert.deepEqual((await read(app)).readonly, [
      { key: "ai.roadmap_agent.enabled", value: true, source: "env" },
      { key: "ai.rag_textbook.enabled", value: false, source: "env" },
    ]);
  } finally { await app.stop(); }
  const unset = await startApp(fakeSettingsPool(), { env: {} });
  try { assert.ok((await read(unset)).readonly.every((flag) => flag.value === false)); } finally { await unset.stop(); }
});
