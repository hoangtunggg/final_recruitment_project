import assert from "node:assert/strict";
import { test } from "node:test";
import {
  abortableDelay, jdAvailableFrom, jdRequestBody, jdSelectionKey, latestJdQuery, nextJdRetryDelay, parseJobIdParam,
  pastedJdState, prepareWithBackoff, reviewFreshness, reviewNotices, runWithJd, studioJobUrl,
} from "../../src/utils/resume-studio/jd-model.js";

const UUID = "0b9f7c52-3f1e-4d6a-9a77-1c2d3e4f5a6b";
const err = (status, code, details) => Object.assign(new Error(code), { status, code, details });

test("parseJobIdParam accepts a uuid (lower-cased) and nothing else", () => {
  assert.equal(parseJobIdParam(UUID), UUID);
  assert.equal(parseJobIdParam(UUID.toUpperCase()), UUID);
  for (const bad of [null, undefined, "", "abc", `${UUID}&x=1`, `${UUID}/../x`, "<script>", `${UUID} `, 5, [UUID]]) assert.equal(parseJobIdParam(bad), null);
});

test("studioJobUrl carries only the job uuid", () => {
  assert.equal(studioJobUrl(UUID), `/cv-studio?jobId=${UUID}`);
  assert.equal(studioJobUrl(UUID, "doc-1"), `/cv-studio/doc-1?jobId=${UUID}`);
  assert.equal(studioJobUrl(null, "doc-1"), "/cv-studio/doc-1");
  assert.equal(studioJobUrl("junk"), "/cv-studio");
  assert.equal(studioJobUrl(UUID, undefined, UUID), `/cv-studio?jobId=${UUID}&resumeId=${UUID}`);
  assert.equal(studioJobUrl(UUID, undefined, ""), `/cv-studio?jobId=${UUID}`);
});

test("jdSelectionKey / jdRequestBody", () => {
  assert.equal(jdSelectionKey({ kind: "none" }), "none");
  assert.equal(jdSelectionKey(null), "none");
  assert.equal(jdSelectionKey({ kind: "job", jobId: UUID }), `job:${UUID}`);
  assert.equal(jdSelectionKey({ kind: "pasted", jdHash: "h1", jdStructured: { title: "x" } }), "pasted:h1");
  assert.deepEqual(jdRequestBody({ kind: "none" }), {});
  assert.deepEqual(jdRequestBody({ kind: "job", jobId: UUID }), { job_id: UUID });
  const jd = { title: "T", skills_required: [] };
  assert.deepEqual(jdRequestBody({ kind: "pasted", jdHash: "h", jdStructured: jd }), { jd_structured: jd });
});

test("latestJdQuery has exactly one of job_id / jd_hash plus ui_language, never JD content", () => {
  const job = latestJdQuery({ jobId: UUID, uiLanguage: "vi", jdStructured: { title: "secret" }, jdText: "secret" });
  assert.deepEqual([...job.keys()].sort(), ["job_id", "ui_language"]);
  const pasted = latestJdQuery({ jdHash: "abc", uiLanguage: "en", jdStructured: { title: "secret" } });
  assert.deepEqual([...pasted.keys()].sort(), ["jd_hash", "ui_language"]);
  assert.doesNotMatch(String(pasted), /secret/);
  assert.throws(() => latestJdQuery({ uiLanguage: "vi" }));
});

test("pastedJdState counts code points between 50 and 20000", () => {
  const n = (k) => "a".repeat(k);
  assert.deepEqual(pastedJdState(n(49)), { size: 49, ok: false, reason: "too_short" });
  assert.deepEqual(pastedJdState(n(50)), { size: 50, ok: true, reason: null });
  assert.equal(pastedJdState(n(20000)).ok, true);
  assert.equal(pastedJdState(n(20001)).reason, "too_long");
  assert.equal(pastedJdState(`${"😀".repeat(25)}`).size, 25);
  assert.equal(pastedJdState("\uFEFF" + n(50)).size, 50);
  assert.equal(pastedJdState(`${n(40)}\t\n\r${n(10)}`).ok, true);
  assert.equal(pastedJdState(`${n(60)}\u0007`).reason, "invalid_chars");
  assert.equal(pastedJdState(`${n(60)}\ud83d`).reason, "invalid_chars");
  assert.equal(pastedJdState(null).size, 0);
});

test("nextJdRetryDelay table", () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((a) => nextJdRetryDelay(a)), [2000, 4000, 8000, 10000, 10000, null, null]);
  assert.equal(nextJdRetryDelay(0, 5000), 5000);
  assert.equal(nextJdRetryDelay(0, 100), 2000);
  assert.equal(nextJdRetryDelay(3, 60000), 10000);
});

test("abortableDelay resolves, and rejects on abort", async () => {
  await abortableDelay(1);
  const c = new AbortController();
  const p = abortableDelay(10000, c.signal);
  c.abort();
  await assert.rejects(p, { name: "AbortError" });
  await assert.rejects(abortableDelay(5, AbortSignal.abort()), { name: "AbortError" });
});

test("prepareWithBackoff retries only jd_processing", async () => {
  const waits = [];
  const wait = async (ms) => waits.push(ms);
  let calls = 0;
  const seen = [];
  const ok = await prepareWithBackoff({
    request: async () => { calls += 1; if (calls < 3) throw err(409, "jd_processing", { retry_after_ms: 2000 }); return { jd_hash: "h" }; },
    wait, onWaiting: (w) => seen.push(w),
  });
  assert.deepEqual(ok, { jd_hash: "h" });
  assert.deepEqual(waits, [2000, 4000]);
  assert.deepEqual(seen, [{ attempt: 1, ms: 2000 }, { attempt: 2, ms: 4000 }]);

  calls = 0;
  await assert.rejects(prepareWithBackoff({ request: async () => { calls += 1; throw err(409, "jd_processing"); }, wait }), { code: "jd_processing" });
  assert.equal(calls, 6);

  calls = 0;
  await assert.rejects(prepareWithBackoff({ request: async () => { calls += 1; throw err(503, "job_unavailable"); }, wait }), { code: "job_unavailable" });
  assert.equal(calls, 1);
});

test("prepareWithBackoff makes no request after abort", async () => {
  const c = new AbortController();
  let calls = 0;
  const p = prepareWithBackoff({
    signal: c.signal,
    request: async () => { calls += 1; throw err(409, "jd_processing"); },
    wait: async () => { c.abort(); },
  });
  await assert.rejects(p, { name: "AbortError" });
  assert.equal(calls, 1);
});

test("runWithJd prepares once on jd_not_ready", async () => {
  let calls = 0;
  let prepared = 0;
  const out = await runWithJd({ call: async () => { calls += 1; if (calls === 1) throw err(409, "jd_not_ready"); return "ok"; }, prepare: async () => { prepared += 1; } });
  assert.equal(out, "ok");
  assert.equal(prepared, 1);
  await assert.rejects(runWithJd({ call: async () => { throw err(409, "jd_not_ready"); }, prepare: async () => {} }), { code: "jd_not_ready" });
  await assert.rejects(runWithJd({ call: async () => { throw err(503, "job_unavailable"); }, prepare: async () => { throw new Error("no"); } }), { code: "job_unavailable" });
});

test("reviewNotices / reviewFreshness combinations", () => {
  const r = (documentStale, documentRevision, jdStatus) => ({ documentStale, documentRevision, jdStatus });
  assert.deepEqual(reviewNotices(r(false, 2, null), 2), []);
  assert.deepEqual(reviewNotices(r(false, 2, "current"), 2), []);
  assert.deepEqual(reviewNotices(r(true, 2, "current"), 2), ["document_stale"]);
  assert.deepEqual(reviewNotices(r(false, 1, null), 2), ["document_stale"]);
  assert.deepEqual(reviewNotices(r(false, 2, "stale"), 2), ["jd_stale"]);
  assert.deepEqual(reviewNotices(r(false, 2, "unknown"), 2), ["jd_unknown"]);
  assert.deepEqual(reviewNotices(r(true, 2, "stale"), 2), ["document_stale", "jd_stale"]);
  assert.deepEqual(reviewNotices(null, 2), []);
  assert.deepEqual(reviewFreshness(r(false, 2, "stale"), 2), { docFresh: true, jdFresh: false });
  assert.deepEqual(reviewFreshness(r(true, 2, null), 2), { docFresh: false, jdFresh: true });
  assert.deepEqual(reviewFreshness(r(false, 2, "unknown"), 2), { docFresh: true, jdFresh: false });
});

test("jdAvailableFrom needs the build flag, the capability and no server 404", () => {
  const caps = { features: { job_check: true } };
  assert.equal(jdAvailableFrom({ flag: true, capabilities: caps, disabledByServer: false }), true);
  assert.equal(jdAvailableFrom({ flag: false, capabilities: caps }), false);
  assert.equal(jdAvailableFrom({ flag: true, capabilities: { features: {} } }), false);
  assert.equal(jdAvailableFrom({ flag: true, capabilities: caps, disabledByServer: true }), false);
});
