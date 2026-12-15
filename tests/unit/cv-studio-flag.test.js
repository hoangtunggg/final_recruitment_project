// Spec 021 US4 (T030-T032): the CV Studio flags come from the runtime answer first and from the build second.
// resolveFlags / buildFlagsFrom / loadRuntimeFlags are pure, so they run here without a browser; CvStudioGate is rendered to static markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILD_FLAGS, FLAG_NAMES, buildFlagsFrom, resolveFlags } from "../../src/components/cv-studio/cv-studio-flag.js";
import { RUNTIME_FLAGS_TIMEOUT_MS, loadRuntimeFlags, loadRuntimeFlagsOnce } from "../../src/context/runtime-flags-loader.js";
import { loadGateRenderer } from "./support/render-cv-studio-gate.mjs";

const NAMES = ["CV_STUDIO_ENABLED", "CV_STUDIO_JD_ENABLED", "INTERVIEW_HANDOFF_ENABLED", "CV_STUDIO_SECTION_REVIEW_ENABLED", "CV_STUDIO_HINTS_ENABLED"];
const allOf = (value) => Object.fromEntries(NAMES.map((name) => [name, value]));
const onlyTrue = (flags) => Object.keys(flags).filter((name) => flags[name]).sort();
const OFF = allOf(false);
const ON = allOf(true);

test("the flags are the five CV Studio / handoff names; the build reads VITE_<name>, on only for the exact text true", () => {
  assert.deepEqual([...FLAG_NAMES].sort(), [...NAMES].sort());
  assert.deepEqual(buildFlagsFrom(Object.fromEntries(NAMES.map((name) => [`VITE_${name}`, "true"]))), ON);
  for (const text of ["TRUE", "1", "yes", "false", "", " true"]) assert.deepEqual(buildFlagsFrom({ VITE_CV_STUDIO_ENABLED: text }), OFF, JSON.stringify(text));
  assert.deepEqual(buildFlagsFrom({ VITE_CV_STUDIO_HINTS_ENABLED: "true" }), { ...OFF, CV_STUDIO_HINTS_ENABLED: true }, "each name has its own variable");
  assert.deepEqual(buildFlagsFrom({}), OFF);
  assert.deepEqual(buildFlagsFrom(undefined), OFF, "node --test has no import.meta.env");
  assert.deepEqual({ ...BUILD_FLAGS }, OFF, "this test run has no VITE_* flags set");
});

test("no runtime answer = the build values, with the parent rule the constants had (a child needs CV Studio on)", () => {
  for (const runtime of [null, undefined]) {
    assert.deepEqual(resolveFlags(ON, runtime), ON);
    assert.deepEqual(resolveFlags(OFF, runtime), OFF);
  }
  assert.deepEqual(onlyTrue(resolveFlags({ ...ON, CV_STUDIO_ENABLED: false }, null)), [], "children are off while the build has CV Studio off");
  assert.deepEqual(onlyTrue(resolveFlags({ ...OFF, CV_STUDIO_ENABLED: true, CV_STUDIO_JD_ENABLED: true }, null)), ["CV_STUDIO_ENABLED", "CV_STUDIO_JD_ENABLED"]);
  assert.deepEqual(resolveFlags(undefined, null), OFF);
});

test("the runtime value wins when the API answered, in both directions (also on where the build is off)", () => {
  const all = (value) => ({ cv_studio: value, cv_studio_jd: value, interview_handoff: value, cv_studio_section_review: value, cv_studio_hints: value });
  assert.deepEqual(resolveFlags(ON, all(false)), OFF, "the emergency switch: the admin turns everything off");
  assert.deepEqual(resolveFlags(OFF, all(true)), ON, "the admin turns it on without a new build");
  assert.deepEqual(onlyTrue(resolveFlags(ON, { cv_studio_jd: false })), ["CV_STUDIO_ENABLED", "CV_STUDIO_HINTS_ENABLED", "CV_STUDIO_SECTION_REVIEW_ENABLED", "INTERVIEW_HANDOFF_ENABLED"], "one flag, the rest from the build");
  assert.deepEqual(onlyTrue(resolveFlags(OFF, { cv_studio_hints: true })), [], "a child on at run time still needs CV Studio on (build off, nothing said)");
});

test("the parent rule is applied to the answer too: CV Studio off at run time turns every child off", () => {
  assert.deepEqual(resolveFlags(ON, { cv_studio: false, cv_studio_jd: true, cv_studio_hints: true }), OFF);
  assert.deepEqual(onlyTrue(resolveFlags(OFF, { cv_studio: true, cv_studio_jd: true })), ["CV_STUDIO_ENABLED", "CV_STUDIO_JD_ENABLED"]);
});

test("an answer that is not usable falls back to the build, flag by flag", () => {
  for (const runtime of ["yes", 5, [], [true], "", NaN]) assert.deepEqual(resolveFlags(ON, runtime), ON, String(runtime));
  // values that are not booleans are ignored one by one; unknown names (screening, limits) change nothing
  const answer = { cv_studio: "false", cv_studio_jd: 0, interview_handoff: null, cv_studio_section_review: {}, cv_studio_hints: false, screening: true, daily_limit: 5 };
  assert.deepEqual(onlyTrue(resolveFlags(ON, answer)), ["CV_STUDIO_ENABLED", "CV_STUDIO_JD_ENABLED", "CV_STUDIO_SECTION_REVIEW_ENABLED", "INTERVIEW_HANDOFF_ENABLED"]);
  assert.deepEqual(Object.keys(resolveFlags(ON, answer)).sort(), [...NAMES].sort(), "only the five flags come out");
});

const never = () => new Promise(() => {});

test("fallback when the API fails: every way of failing ends as null, so the build values stay in force", async () => {
  const failures = {
    "network error": () => Promise.reject(new Error("Network Error")),
    "HTTP 500 / 404 (axios rejects)": () => Promise.reject(Object.assign(new Error("Request failed"), { response: { status: 500 } })),
    "throws before returning a promise": () => { throw new Error("boom"); },
    "empty body": () => Promise.resolve(undefined),
    "no flags key": () => Promise.resolve({ success: true }),
    "flags is a string": () => Promise.resolve({ flags: "cv_studio" }),
    "flags is a list": () => Promise.resolve({ flags: [true] }),
    "flags is null": () => Promise.resolve({ flags: null }),
  };
  for (const [name, fetchPublic] of Object.entries(failures)) {
    const runtime = await loadRuntimeFlags(fetchPublic);
    assert.equal(runtime, null, name);
    assert.deepEqual(resolveFlags(ON, runtime), ON, `${name}: the page keeps the build flags`);
    assert.deepEqual(resolveFlags(OFF, runtime), OFF, name);
  }
});

test("fallback when the API is too slow: gives up after the timeout and aborts the request", async () => {
  assert.equal(RUNTIME_FLAGS_TIMEOUT_MS, 2000);
  let signal;
  const started = Date.now();
  const runtime = await loadRuntimeFlags((options) => { signal = options.signal; return never(); }, { timeoutMs: 30 });
  assert.equal(runtime, null);
  assert.ok(Date.now() - started < 1500, "it does not wait for a request that never answers");
  assert.equal(signal.aborted, true, "the pending request is cancelled");
});

test("a good answer is passed through as the flags object and its request is not aborted", async () => {
  const flags = { cv_studio: true, cv_studio_jd: false };
  let signal;
  assert.deepEqual(await loadRuntimeFlags((options) => { signal = options.signal; return Promise.resolve({ flags }); }), flags);
  assert.equal(signal.aborted, false, "a request that answered in time is not aborted");
});

test("loadRuntimeFlagsOnce: one request per page load, whoever asks (StrictMode mounts twice)", async () => {
  let calls = 0;
  const fetchPublic = () => { calls += 1; return Promise.resolve({ flags: { cv_studio: true } }); };
  const [first, second] = await Promise.all([loadRuntimeFlagsOnce(fetchPublic), loadRuntimeFlagsOnce(fetchPublic)]);
  assert.deepEqual(first, { cv_studio: true });
  assert.equal(second, first);
  await loadRuntimeFlagsOnce(fetchPublic);
  assert.equal(calls, 1);
});

test("CvStudioGate: spinner while the flags load, 'temporarily off' when CV Studio is off, the page when it is on", async () => {
  const render = await loadGateRenderer();
  const loading = render({ runtime: null, loaded: false });
  assert.match(loading, /data-testid="cv-studio-gate-loading"/);
  assert.doesNotMatch(loading, /cv-studio-off|page-chunk-pending/, "no flash of the off notice before the answer");

  const off = render({ runtime: { cv_studio: false }, loaded: true });
  assert.match(off, /data-testid="cv-studio-off"/);
  assert.match(off, /CV Studio đang tạm tắt/);
  assert.match(off, /href="\/"/, "a way back to the home page");
  assert.match(render({ runtime: { cv_studio: false }, loaded: true }, "en"), /CV Studio is temporarily off/);
  assert.match(render({ runtime: null, loaded: true }), /cv-studio-off/, "no answer and the build has it off (the test build): the same notice");

  const on = render({ runtime: { cv_studio: true }, loaded: true });
  assert.match(on, /data-testid="page-chunk-pending"/, "the gate let the page through (its chunk is lazy)");
  assert.doesNotMatch(on, /cv-studio-off|cv-studio-gate-loading/);
});

test("the public flag call sends no token and asks only /api/settings/public", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../../src/services/settingService.js", import.meta.url), "utf8");
  const line = source.split(/\r?\n/).find((text) => text.includes("getPublicFlags"));
  assert.match(line, /axios\.get\(`\$\{API_BASE_URL\}\/api\/settings\/public`, \{ signal \}\)/);
  assert.doesNotMatch(line, /getAuthHeaders|Authorization/);
});

test("every flag has its VITE variable written out in the build read (Vite inlines them one by one)", async () => {
  const { readFileSync } = await import("node:fs");
  const source = readFileSync(new URL("../../src/components/cv-studio/cv-studio-flag.js", import.meta.url), "utf8");
  for (const name of FLAG_NAMES) assert.ok(source.includes(`VITE_${name}: import.meta.env.VITE_${name},`), `VITE_${name}`);
  const code = source.split(/\r?\n/).filter((line) => !line.trimStart().startsWith("//")).join("\n");
  assert.doesNotMatch(code, /import\.meta\.env[^.]/, "no bare import.meta.env: it would embed every VITE_* variable in the bundle");
});
