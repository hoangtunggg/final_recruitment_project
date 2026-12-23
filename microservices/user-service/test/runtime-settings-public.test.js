// GET /settings/public (spec 021 T028-T029, US4 AS3): anyone can read the feature flags, and nothing but the feature flags.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createRuntimeSettings, SETTINGS_REGISTRY } = require("@jobportal/service-kit");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");

const stored = (value, version = 1) => ({ value: { v: value }, version });
const FIVE = ["cv_studio", "cv_studio_hints", "cv_studio_section_review", "interview_handoff", "screening"];
const publicCall = (app, options) => app.call("GET", "/settings/public", { as: null, ...options });

test("an anonymous caller gets the five flags, all booleans, off when nothing is set; cached for 30 s", async () => {
  const pool = fakeSettingsPool();
  const app = await startApp(pool, { env: {} });
  try {
    const response = await publicCall(app);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=30");
    const body = await response.json();
    assert.deepEqual(Object.keys(body), ["flags"], "the contract shape: { flags } and nothing next to it");
    assert.deepEqual(Object.keys(body.flags).sort(), FIVE);
    assert.ok(Object.values(body.flags).every((value) => value === false));
  } finally { await app.stop(); }
});

test("a garbage or expired token is ignored: still 200 (the route has no auth at all)", async () => {
  const app = await startApp(fakeSettingsPool(), { env: {} });
  try {
    for (const authorization of ["Bearer not.a.token", "Bearer ", "Basic abc", "garbage"]) {
      assert.equal((await publicCall(app, { headers: { authorization } })).status, 200, authorization);
    }
    assert.equal((await publicCall(app, { as: "employer" })).status, 200, "a signed-in employer gets the same answer");
    assert.equal((await app.call("GET", "/settings/runtime", { as: null })).status, 401, "the admin route still needs a token");
  } finally { await app.stop(); }
});

test("nothing leaks: no limit, notice version, or status list appears in the response", async () => {
  const pool = fakeSettingsPool({
    "cv_studio.daily_limit": stored(77), "consent.cv_studio.notice_version": stored("v1"),
    "interview.helper_daily_limit": stored(1234), "applications.status_options": stored([{ code: "pending" }]), "cv_studio.enabled": stored(true),
  });
  const app = await startApp(pool, { env: { ROADMAP_AGENT_ENABLED: "true", INTERNAL_SERVICE_TOKEN: "secret-token", CV_STUDIO_NOTICE_VERSION: "v9" } });
  try {
    const text = await (await publicCall(app)).text();
    assert.deepEqual(Object.keys(JSON.parse(text).flags).sort(), FIVE);
    for (const forbidden of ["daily_limit", "limit", "notice", "status", "pending", "version", "roadmap", "secret", "1234", "77"]) {
      assert.ok(!text.toLowerCase().includes(forbidden), `the response must not contain "${forbidden}": ${text}`);
    }
    const asked = pool.calls.filter(({ sql }) => /FROM system_settings/.test(sql)).flatMap(({ params }) => params[0] ?? []);
    assert.ok(asked.every((key) => key.endsWith(".enabled")), `only flag rows are read: ${asked}`);
  } finally { await app.stop(); }
});

test("a saved value beats the env, the env beats the default, a child is off while its parent is off", async () => {
  const cases = [
    // [rows, env, expected true flags]
    [{}, { CV_STUDIO_ENABLED: "true", CV_STUDIO_SECTION_REVIEW_ENABLED: "true", CV_STUDIO_HINTS_ENABLED: "true" }, ["cv_studio", "cv_studio_hints", "cv_studio_section_review"]],
    [{ "cv_studio.enabled": stored(false) }, { CV_STUDIO_ENABLED: "true", CV_STUDIO_SECTION_REVIEW_ENABLED: "true", INTERVIEW_HANDOFF_ENABLED: "true", SCREENING_ENABLED: "true" }, ["screening"]],
    [{ "cv_studio.enabled": stored(true), "cv_studio.section_review.enabled": stored(true), "interview.handoff.enabled": stored(true) }, {}, ["cv_studio", "cv_studio_section_review", "interview_handoff"]],
    [{ "cv_studio.section_review.enabled": stored(true) }, {}, []], // child saved on, parent still off
    [{ "cv_studio.hints.enabled": stored(false) }, { CV_STUDIO_ENABLED: "true", CV_STUDIO_HINTS_ENABLED: "true" }, ["cv_studio"]],
    [{ "cv_studio.enabled": stored("yes") }, { CV_STUDIO_ENABLED: "true" }, ["cv_studio"]], // a stored value of the wrong type is skipped
  ];
  for (const [rows, env, expected] of cases) {
    const app = await startApp(fakeSettingsPool(rows), { env });
    try {
      const { flags } = await (await publicCall(app)).json();
      assert.deepEqual(Object.keys(flags).filter((name) => flags[name]).sort(), expected, JSON.stringify({ rows, env }));
    } finally { await app.stop(); }
  }
});

test("the answer equals what the services' own reader says for the same saved values and env (one rule, two implementations)", async () => {
  const combos = [
    [{}, {}], [{ "cv_studio.enabled": true }, {}], [{ "cv_studio.enabled": true, "cv_studio.section_review.enabled": true }, { CV_STUDIO_HINTS_ENABLED: "true" }],
    [{ "cv_studio.enabled": false }, { CV_STUDIO_ENABLED: "true", INTERVIEW_HANDOFF_ENABLED: "true" }], [{ "screening.enabled": true }, { CV_STUDIO_ENABLED: "true" }],
  ];
  const nameOf = (key) => key.replace(/\.enabled$/, "").replaceAll(".", "_");
  for (const [saved, env] of combos) {
    const reader = createRuntimeSettings({ env });
    reader.setValuesForTests(saved);
    const expected = Object.fromEntries(SETTINGS_REGISTRY.filter((d) => d.public).map((d) => [nameOf(d.key), reader.get(d.key)]));
    const app = await startApp(fakeSettingsPool(Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, stored(v)]))), { env });
    try {
      assert.deepEqual((await (await publicCall(app)).json()).flags, expected, JSON.stringify({ saved, env }));
    } finally { await app.stop(); }
  }
});

test("the endpoint only reads: no write, no history, no transaction", async () => {
  const pool = fakeSettingsPool({ "cv_studio.enabled": stored(true) });
  const app = await startApp(pool, { env: {} });
  try {
    await publicCall(app);
    assert.equal(pool.history.length, 0);
    assert.deepEqual(pool.events, []);
    assert.ok(pool.calls.every(({ sql }) => /^SELECT/.test(sql)));
  } finally { await app.stop(); }
});
