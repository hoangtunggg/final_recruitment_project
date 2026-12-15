// Spec 021 T016-T018: the limits and flags interview-service enforces come from the runtime reader AT CALL TIME. A value the admin
// saved (set here through setValuesForTests, as if user-service had sent it) beats the env, applies to the next request with no
// restart, and with no saved value the old env behaviour holds. Every scenario puts the reader back to "nothing saved" afterwards.
const test = require("node:test");
const assert = require("node:assert/strict");
const { runtimeSettings } = require("@jobportal/service-kit");
const { startHarness, DOC } = require("../test-support/cv-studio-harness");
const { startServerApp } = require("../test-support/server-app");

const PASTED = "We need a backend engineer with Node.js and PostgreSQL experience for payment APIs.";
const ui = (values) => runtimeSettings.setValuesForTests(values);
const scenario = (name, run) => test(name, async () => { try { await run(); } finally { ui({}); } });
const body = async (response) => ({ status: response.status, ...(await response.json()) });

async function withEnv(vars, run) {
  const saved = Object.fromEntries(Object.keys(vars).map((name) => [name, process.env[name]]));
  const set = (values) => { for (const [name, value] of Object.entries(values)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } };
  set(vars);
  try { return await run(); } finally { set(saved); }
}
async function withHarness(run, options) {
  const h = await startHarness(options);
  try { await run(h); } finally { await h.stop(); }
}

scenario("cv_studio.daily_limit: a limit of 2 blocks the 3rd call; changing it applies to the next call, no restart", () => withHarness(async (h) => {
  h.state.ai["/api/resume/parse"] = () => ({ status: 200, body: { contract_version: "1.0", resume: {}, warnings: [] } });
  ui({ "cv_studio.daily_limit": 2 });
  assert.deepEqual((await body(await h.get("/quota"))).data, { limit: 2, used: 0, remaining: 2 });
  assert.equal((await h.upload()).status, 200);
  assert.equal((await h.upload()).status, 200);
  const blocked = await body(await h.upload());
  assert.deepEqual([blocked.status, blocked.code], [429, "cv_studio_quota_exceeded"]);
  assert.equal(h.aiCalls("/api/resume/parse").length, 2, "the 3rd call never reached ai-service");

  ui({ "cv_studio.daily_limit": 3 });
  assert.equal((await h.upload()).status, 200);
  ui({ "cv_studio.daily_limit": 0 });
  assert.equal((await h.upload()).status, 429, "0 blocks every new call");
}));

scenario("cv_studio.daily_limit: nothing saved -> the env value as before; env text that is not a whole number -> the default 30", () => withHarness(async (h) => {
  const limit = async () => (await body(await h.get("/quota"))).data.limit;
  assert.equal(await limit(), 3, "the harness env");
  await withEnv({ CV_STUDIO_DAILY_LIMIT: "1" }, async () => assert.equal(await limit(), 1));
  await withEnv({ CV_STUDIO_DAILY_LIMIT: "0" }, async () => assert.equal(await limit(), 0));
  await withEnv({ CV_STUDIO_DAILY_LIMIT: undefined }, async () => assert.equal(await limit(), 30));
  await withEnv({ CV_STUDIO_DAILY_LIMIT: "many" }, async () => assert.equal(await limit(), 30, "was NaN (no limit) before spec 021"));
  ui({ "cv_studio.daily_limit": 7 });
  await withEnv({ CV_STUDIO_DAILY_LIMIT: "1" }, async () => assert.equal(await limit(), 7, "saved beats env"));
}));

scenario("cv_studio.jd.enabled: saved off -> 404 cv_studio_jd_disabled although env is on; saved on beats env off; nothing saved -> env", async () => {
  await withHarness(async (h) => {
    ui({ "cv_studio.jd.enabled": false });
    const off = await body(await h.post("/jd", { jd_text: PASTED }));
    assert.deepEqual([off.status, off.code], [404, "cv_studio_jd_disabled"]);
    assert.equal(h.state.calls.ai.length + h.state.calls.resume.length, 0, "refused before consent, quota and AI");
    ui({});
    assert.equal((await h.post("/jd", { jd_text: PASTED })).status, 200, "env on, nothing saved");
  });
  await withHarness(async (h) => {
    assert.equal((await h.post("/jd", { jd_text: PASTED })).status, 404, "env off, nothing saved");
    ui({ "cv_studio.jd.enabled": true });
    assert.equal((await h.post("/jd", { jd_text: PASTED })).status, 200);
  }, { jd: false });
});

scenario("cv_studio.enabled: the master switch is read per request; a child flag saved on does not outlive its parent", async () => {
  await withHarness(async (h) => {
    ui({ "cv_studio.enabled": false });
    assert.deepEqual(await body(await h.get("/quota")).then(({ status, code }) => [status, code]), [404, "cv_studio_disabled"]);
    ui({ "cv_studio.enabled": true, "cv_studio.daily_limit": 9 });
    assert.equal((await body(await h.get("/quota"))).data.limit, 9);
  });
  await withHarness(async (h) => {
    ui({ "cv_studio.jd.enabled": true });
    assert.equal((await h.get("/quota")).status, 404, "env master switch off, nothing saved for it");
    assert.equal(runtimeSettings.get("cv_studio.jd.enabled"), false, "the parent rule: JD cannot be on while CV Studio is off");
  }, { enabled: false });
});

// [flag key, env name, a request that the flag guards, the 404 code when off, what the same request answers when on]
const GUARDED = [
  ["cv_studio.hints.enabled", "CV_STUDIO_HINTS_ENABLED", (h) => h.post(`/documents/${DOC}/hints`, { revision: 2 }), "cv_studio_hints_disabled"],
  ["cv_studio.section_review.enabled", "CV_STUDIO_SECTION_REVIEW_ENABLED", (h) => h.post(`/documents/${DOC}/review`, { revision: 2, ui_language: "en", scope: "not-a-scope" }), "cv_studio_section_review_disabled"],
];
for (const [key, envName, request, disabledCode] of GUARDED) {
  scenario(`${key}: saved value beats env both ways; nothing saved -> env ("true" only, as before)`, () => withHarness(async (h) => {
    const disabled = async () => (await body(await request(h))).code === disabledCode;
    await withEnv({ [envName]: "true" }, async () => {
      assert.equal(await disabled(), false, "env on");
      ui({ [key]: false });
      assert.equal(await disabled(), true, "saved off beats env on");
    });
    ui({});
    await withEnv({ [envName]: undefined }, async () => {
      assert.equal(await disabled(), true, "env unset");
      ui({ [key]: true });
      assert.equal(await disabled(), false, "saved on beats env unset");
    });
    ui({});
    await withEnv({ [envName]: "TRUE" }, async () => assert.equal(await disabled(), true, "only the exact text true switches a flag on"));
  }));
}

scenario("interview.daily_limit / interview.helper_daily_limit: read per use, not at module load (FR-012)", async () => {
  const sessions = require("../src/session-store");
  const claimPool = (used) => ({ connect: async () => ({ release() {}, query: async (sql) => (/count\(\*\)/.test(sql) ? { rows: [{ used }] } : { rows: [] }) }) });
  const claim = (used) => sessions.claimSession(claimPool(used), { sessionId: "session-12345678", userId: "u1", track: "backend" });
  const helperPool = (calls) => ({ query: async () => ({ rows: [{ calls }] }) });
  const quota = async () => (await body(await (await startServerApp({ pool: { query: async () => ({ rows: [{ used: 1 }] }) } }).then(async (app) => { try { return await app.call("GET", "/quota"); } finally { await app.stop(); } })))).data;

  assert.equal((await claim(2)).status, "new", "default 3: two used, one left");
  ui({ "interview.daily_limit": 2 });
  assert.equal((await claim(2)).status, "quota");
  assert.deepEqual(await quota(), { limit: 2, used: 1, remaining: 1 }, "GET /quota shows the saved limit");
  ui({ "interview.daily_limit": 5 });
  assert.equal((await claim(4)).status, "new");
  assert.deepEqual(await quota(), { limit: 5, used: 1, remaining: 4 });
  ui({});
  await withEnv({ INTERVIEW_DAILY_LIMIT: "4" }, async () => assert.equal((await quota()).limit, 4));

  assert.equal(await sessions.takeHelperCall(helperPool(301), "u1"), false, "default 300");
  assert.equal(await sessions.takeHelperCall(helperPool(300), "u1"), true);
  ui({ "interview.helper_daily_limit": 3 });
  assert.equal(await sessions.takeHelperCall(helperPool(4), "u1"), false);
  assert.equal(await sessions.takeHelperCall(helperPool(3), "u1"), true);
});

scenario("POST /ai/start: the quota message carries the limit in force now; the handoff flag follows the saved value and its parent", async () => {
  const seen = [];
  const deps = { sessions: { claimSession: async (_pool, claim) => { seen.push(claim); return { status: "quota" }; } } };
  const start = async (app) => body(await app.call("POST", "/ai/start", { session_id: "session-12345678", track: "backend" }));
  const app = await startServerApp({ flag: "false", deps });
  try {
    ui({ "interview.daily_limit": 5 });
    const refused = await start(app);
    assert.deepEqual([refused.status, refused.code, refused.error], [429, "interview_quota_exceeded", "Daily limit of 5 interview sessions reached"]);
    assert.equal(seen[0].handoff, undefined, "handoff off: the claim carries no handoff");

    ui({ "interview.handoff.enabled": true });
    await start(app);
    assert.equal(seen[1].handoff, undefined, "saved on, but cv_studio.enabled is off: still the old flow");
    ui({ "cv_studio.enabled": true, "interview.handoff.enabled": true });
    await start(app);
    assert.deepEqual(seen[2].handoff, { on: true, reviewId: null });

    ui({ "cv_studio.enabled": true });
    await withEnv({ INTERVIEW_HANDOFF_ENABLED: "true" }, async () => { await start(app); });
    assert.deepEqual(seen[3].handoff, { on: true, reviewId: null }, "nothing saved for the flag: env");
  } finally { await app.stop(); }
});

scenario("cv_studio.jd_worker.enabled: checked on every tick, so the admin screen can start and stop a running worker", async () => {
  const { createJdWorker } = require("../src/cv-studio/jd-extraction-worker");
  const pool = { query: () => { throw new Error("database touched"); }, connect: () => { throw new Error("database touched"); } };
  const usage = { hasBudget: async () => false, dailyLimit: () => 250 }; // an enabled worker stops here: no budget, still no database
  const worker = createJdWorker({ pool, logger: {}, deps: { usage } });
  await withEnv({ CV_STUDIO_JD_WORKER_ENABLED: undefined }, async () => assert.equal(await worker.runOnce(), "disabled"));
  ui({ "cv_studio.enabled": true, "cv_studio.jd_worker.enabled": true });
  assert.equal(await worker.runOnce(), "daily_limit", "saved on: past the gate");
  ui({ "cv_studio.enabled": true, "cv_studio.jd_worker.enabled": false });
  await withEnv({ CV_STUDIO_ENABLED: "true", CV_STUDIO_JD_WORKER_ENABLED: "true" }, async () => assert.equal(await worker.runOnce(), "disabled", "saved off beats env on"));
});
