// T007 + T024: the reader. No network, no timers: fetch, clock, env and the interval are injected.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createRuntimeSettings, INTERNAL_PATH } = require("../src/runtime-settings");

const reply = (values, status = 200) => async () => ({ ok: status < 400, status, json: async () => ({ values, at: "2026-12-15T05:00:00Z" }) });
const recorder = () => { const lines = []; const at = (level) => (object, message) => lines.push({ level, ...object, message }); return { lines, info: at("info"), warn: at("warn") }; };
const make = (options = {}) => createRuntimeSettings({ env: {}, baseUrl: "http://user-service:3000", token: "svc", logger: recorder(), ...options });

test("empty store: env wins over the default, with the old reading (flag only for the exact text 'true')", () => {
  const settings = make({ env: { CV_STUDIO_ENABLED: "true", CV_STUDIO_JD_ENABLED: "TRUE", CV_STUDIO_DAILY_LIMIT: "40", INTERVIEW_DAILY_LIMIT: "0" } });
  assert.equal(settings.get("cv_studio.enabled"), true);
  assert.equal(settings.get("cv_studio.jd.enabled"), false, "'TRUE' was never on in the old code either");
  assert.equal(settings.get("cv_studio.daily_limit"), 40);
  assert.equal(settings.get("interview.daily_limit"), 0, "'0' is a real value, not 'unset'");
  assert.deepEqual(settings.describe("cv_studio.daily_limit"), { value: 40, source: "env" });
});

test("empty store and empty env: the registry defaults; empty / garbage env text falls back to the default", () => {
  const settings = make({ env: { CV_STUDIO_DAILY_LIMIT: "", INTERVIEW_DAILY_LIMIT: "many", CV_STUDIO_JD_WORKER_DAILY_LIMIT: "2.5" } });
  assert.deepEqual(settings.describe("cv_studio.daily_limit"), { value: 30, source: "default" });
  assert.equal(settings.get("interview.daily_limit"), 3);
  assert.equal(settings.get("cv_studio.jd_worker.daily_limit"), 250);
  assert.equal(settings.get("interview.helper_daily_limit"), 300);
  assert.equal(settings.get("screening.company_daily_limit"), 200);
  assert.equal(settings.get("screening.enabled"), false);
});

test("env is read at call time, not at creation", () => {
  const env = {};
  const settings = make({ env });
  assert.equal(settings.get("cv_studio.daily_limit"), 30);
  env.CV_STUDIO_DAILY_LIMIT = "12";
  assert.equal(settings.get("cv_studio.daily_limit"), 12);
});

test("UI value wins over env and default, including false and 0", () => {
  const settings = make({ env: { CV_STUDIO_ENABLED: "true", CV_STUDIO_DAILY_LIMIT: "40" } });
  settings.setValuesForTests({ "cv_studio.enabled": false, "cv_studio.daily_limit": 0 });
  assert.deepEqual(settings.describe("cv_studio.enabled"), { value: false, source: "ui" });
  assert.deepEqual(settings.describe("cv_studio.daily_limit"), { value: 0, source: "ui" });
});

test("parent flag off -> child off, whichever source set the child", () => {
  const settings = make({ env: { CV_STUDIO_ENABLED: "false", CV_STUDIO_JD_ENABLED: "true" } });
  assert.equal(settings.get("cv_studio.jd.enabled"), false);
  assert.equal(settings.describe("cv_studio.jd.enabled").source, "parent");
  settings.setValuesForTests({ "cv_studio.jd.enabled": true, "interview.handoff.enabled": true });
  assert.equal(settings.get("cv_studio.jd.enabled"), false, "a UI 'on' under an env-off parent is still off");
  settings.setValuesForTests({ "cv_studio.enabled": true, "cv_studio.jd.enabled": true, "interview.handoff.enabled": true });
  assert.equal(settings.get("cv_studio.jd.enabled"), true);
  assert.equal(settings.get("interview.handoff.enabled"), true);
  settings.setValuesForTests({ "cv_studio.enabled": false, "cv_studio.jd.enabled": true, "cv_studio.hints.enabled": true });
  assert.equal(settings.get("cv_studio.hints.enabled"), false, "turning the parent off in the UI turns every child off");
  assert.equal(settings.get("screening.enabled"), false, "screening has no parent");
});

test("unknown key is a programming error", () => {
  assert.throws(() => make().get("cv_studio.typo"), /unknown runtime setting/);
});

test("refresh: calls user-service with the internal token and unwraps { value, version }", async () => {
  const calls = [];
  const settings = make({ fetchFn: async (url, init) => { calls.push({ url, init }); return reply({ "cv_studio.daily_limit": { value: 40, version: 3 }, "cv_studio.enabled": { value: false, version: 1 } })(); } });
  assert.equal(await settings.refresh(), true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `http://user-service:3000${INTERNAL_PATH}`);
  assert.equal(INTERNAL_PATH, "/api/users/internal/settings/runtime");
  assert.equal(calls[0].init.headers["x-internal-service-token"], "svc");
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.equal(settings.get("cv_studio.daily_limit"), 40);
  assert.equal(settings.get("cv_studio.enabled"), false);
});

test("refresh: a trailing slash in USER_SERVICE_URL does not double up; env supplies URL and token", async () => {
  const calls = [];
  const settings = createRuntimeSettings({
    env: { USER_SERVICE_URL: "http://u:3000/", INTERNAL_SERVICE_TOKEN: "from-env" }, logger: recorder(),
    fetchFn: async (url, init) => { calls.push({ url, token: init.headers["x-internal-service-token"] }); return reply({})(); },
  });
  await settings.refresh();
  assert.deepEqual(calls, [{ url: "http://u:3000/api/users/internal/settings/runtime", token: "from-env" }]);
});

test("refresh: a key that went away (admin reset) returns to env / default", async () => {
  let body = { "cv_studio.daily_limit": { value: 40, version: 3 } };
  const settings = make({ env: { CV_STUDIO_DAILY_LIMIT: "35" }, fetchFn: async () => reply(body)() });
  await settings.refresh();
  assert.equal(settings.get("cv_studio.daily_limit"), 40);
  body = {};
  await settings.refresh();
  assert.deepEqual(settings.describe("cv_studio.daily_limit"), { value: 35, source: "env" });
});

test("refresh: unknown keys and invalid stored values are ignored (the rest still applies)", async () => {
  const settings = make({ fetchFn: reply({
    "future.key": { value: 1, version: 1 }, "cv_studio.daily_limit": { value: 9999, version: 1 }, "interview.daily_limit": { value: "x", version: 1 },
    "cv_studio.hints.enabled": "garbage", "cv_studio.enabled": { value: true, version: 2 }, "interview.helper_daily_limit": { value: 0, version: 1 },
  }) });
  await settings.refresh();
  assert.equal(settings.get("cv_studio.daily_limit"), 30);
  assert.equal(settings.get("interview.daily_limit"), 3);
  assert.equal(settings.get("cv_studio.enabled"), true);
  assert.equal(settings.get("interview.helper_daily_limit"), 0, "{v: 0} stays 0");
});

test("user-service 500 / bad body / network error: keep the last values", async () => {
  let respond = reply({ "cv_studio.daily_limit": { value: 40, version: 3 } });
  const settings = make({ fetchFn: (...args) => respond(...args) });
  await settings.refresh();
  for (const failing of [reply({}, 500), async () => ({ ok: true, status: 200, json: async () => ({ nope: 1 }) }), async () => { throw new TypeError("fetch failed"); }]) {
    respond = failing;
    assert.equal(await settings.refresh(), false);
    assert.equal(settings.get("cv_studio.daily_limit"), 40);
  }
});

test("timeout: a user-service that never answers is cut off and the last values stay", async () => {
  let hang = false;
  // AbortSignal.timeout() timers are unref'd (a real socket keeps the loop alive); this ref'd timer plays the socket.
  const hanging = (signal) => new Promise((_resolve, reject) => {
    const socket = setTimeout(() => {}, 5000);
    signal.addEventListener("abort", () => { clearTimeout(socket); reject(signal.reason); });
  });
  const fetchFn = (url, { signal }) => (hang ? hanging(signal) : reply({ "cv_studio.daily_limit": { value: 40, version: 1 } })());
  const settings = make({ fetchFn, timeoutMs: 20 });
  await settings.refresh();
  hang = true;
  assert.equal(await settings.refresh(), false);
  assert.equal(settings.get("cv_studio.daily_limit"), 40);
});

test("a failure warns at most once a minute", async () => {
  let clock = 1_000_000;
  const logger = recorder();
  const settings = make({ logger, now: () => clock, fetchFn: reply({}, 500) });
  await settings.refresh(); await settings.refresh();
  clock += 59_000; await settings.refresh();
  assert.equal(logger.lines.filter((line) => line.level === "warn").length, 1);
  clock += 2_000; await settings.refresh(); await settings.refresh();
  assert.equal(logger.lines.filter((line) => line.level === "warn").length, 2);
});

test("an effective value that changes is logged once, with its source; unchanged refreshes are silent", async () => {
  const logger = recorder();
  let body = { "cv_studio.daily_limit": { value: 40, version: 1 } };
  const settings = make({ logger, fetchFn: async () => reply(body)() });
  await settings.refresh(); await settings.refresh();
  assert.deepEqual(logger.lines, [{ level: "info", key: "cv_studio.daily_limit", from: 30, to: 40, source: "ui", message: "runtime setting changed" }]);
  body = {};
  await settings.refresh();
  assert.deepEqual(logger.lines.at(-1), { level: "info", key: "cv_studio.daily_limit", from: 40, to: 30, source: "default", message: "runtime setting changed" });
});

test("one load at a time: a refresh while another is running shares it", async () => {
  let calls = 0; let release;
  const settings = make({ fetchFn: async () => { calls += 1; await new Promise((resolve) => { release = resolve; }); return reply({})(); } });
  const first = settings.refresh();
  const second = settings.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test("start: no USER_SERVICE_URL -> no fetch, no timer, a logger without methods is fine", async () => {
  let fetched = 0; let timers = 0;
  const settings = createRuntimeSettings({ env: {}, logger: {}, fetchFn: async () => { fetched += 1; }, setIntervalFn: () => { timers += 1; } });
  assert.equal(await settings.start({ logger: {} }), false);
  assert.equal(await settings.start(), false);
  assert.deepEqual([fetched, timers], [0, 0]);
});

test("start: loads once now, schedules an unref'd 30 s timer, is idempotent; stop clears it", async () => {
  const timers = []; const cleared = [];
  const fakeTimer = { unref() { this.unrefed = true; } };
  let calls = 0;
  const settings = make({
    fetchFn: async () => { calls += 1; return reply({ "interview.daily_limit": { value: 7, version: 1 } })(); },
    setIntervalFn: (fn, ms) => { timers.push({ fn, ms }); return fakeTimer; }, clearIntervalFn: (timer) => cleared.push(timer),
  });
  assert.equal(await settings.start(), true);
  assert.equal(await settings.start(), true);
  assert.equal(settings.get("interview.daily_limit"), 7);
  assert.deepEqual([calls, timers.length, timers[0].ms, fakeTimer.unrefed], [1, 1, 30000, true]);
  await timers[0].fn();
  await settings.refresh();
  assert.equal(calls, 3);
  settings.stop();
  assert.deepEqual(cleared, [fakeTimer]);
});

test("start never rejects and never blocks on a dead user-service", async () => {
  const settings = make({ fetchFn: async () => { throw new Error("ECONNREFUSED"); }, setIntervalFn: () => ({ unref() {} }) });
  assert.equal(await settings.start(), false);
  assert.equal(settings.get("cv_studio.daily_limit"), 30);
});

test("getScoringDefaults: registry default, then the saved value, always a copy", async () => {
  const settings = make({ fetchFn: reply({}) });
  const first = settings.getScoringDefaults();
  assert.deepEqual(first, { importance_weight: { required: 2, nice_to_have: 1 }, factor: { strong: 1, weak: 0.4, missing: 0 }, group_weight: { skills: 60, experience: 20, education: 10, other: 10 } });
  first.group_weight.skills = 1;
  assert.equal(settings.getScoringDefaults().group_weight.skills, 60, "editing the returned object does not change the registry");
  const saved = { ...first, group_weight: { skills: 50, experience: 30, education: 10, other: 10 } };
  const loaded = make({ fetchFn: reply({ "scoring.defaults": { value: saved, version: 2 } }) });
  await loaded.refresh();
  assert.deepEqual(loaded.getScoringDefaults(), saved);
  loaded.getScoringDefaults().group_weight.skills = 99;
  assert.equal(loaded.getScoringDefaults().group_weight.skills, 50);
});

test("a saved scoring.defaults that breaks the rules (sum != 100) is ignored", async () => {
  const bad = { importance_weight: { required: 2, nice_to_have: 1 }, factor: { strong: 1, weak: 0.4, missing: 0 }, group_weight: { skills: 90, experience: 20, education: 10, other: 10 } };
  const settings = make({ fetchFn: reply({ "scoring.defaults": { value: bad, version: 2 } }) });
  await settings.refresh();
  assert.equal(settings.getScoringDefaults().group_weight.skills, 60);
});
