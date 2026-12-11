import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  canShowJobCta, initialJdSelection, isJdDisabledError, jdAvailableFrom, jobIdIfAvailable, latestRoute, prepareJdBody, prepareWithBackoff,
  runWithJd, selectJdKind, visibleError,
} from "../../src/utils/resume-studio/jd-model.js";
import { canApplySuggestion, evidenceLinks, showSkillTable, skillCell } from "../../src/utils/resume-studio/skill-match-model.js";

const src = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const UUID = "0b9f7c52-3f1e-4d6a-9a77-1c2d3e4f5a6b";
const err = (status, code, details) => Object.assign(new Error(code), { status, code, details });
const on = { features: { job_check: true } };

test("jdAvailableFrom needs the flag, job_check true and no server turn-off", () => {
  assert.equal(jdAvailableFrom({ flag: true, capabilities: on }), true);
  assert.equal(jdAvailableFrom({ flag: false, capabilities: on }), false);
  assert.equal(jdAvailableFrom({ flag: true, capabilities: { features: { job_check: false } } }), false);
  assert.equal(jdAvailableFrom({ flag: true, capabilities: undefined }), false);
  assert.equal(jdAvailableFrom({ flag: true, capabilities: on, disabledByServer: true }), false);
});

test("selection, job id and job fetch follow availability", () => {
  assert.equal(jobIdIfAvailable(UUID, true), UUID);
  assert.equal(jobIdIfAvailable(UUID, false), null);
  assert.equal(jobIdIfAvailable(null, true), null);
  assert.deepEqual(initialJdSelection(UUID, true), { kind: "job", jobId: UUID });
  assert.deepEqual(initialJdSelection(UUID, false), { kind: "none" });
  assert.deepEqual(initialJdSelection(null, true), { kind: "none" });
  assert.deepEqual(selectJdKind("job", { jobId: UUID, available: true }), { kind: "job", jobId: UUID });
  assert.deepEqual(selectJdKind("job", { jobId: UUID, available: false }), { kind: "none" });
  assert.deepEqual(selectJdKind("job", { jobId: null, available: true }), { kind: "none" });
  assert.deepEqual(selectJdKind("none", { jobId: UUID, available: true }), { kind: "none" });
});

test("isJdDisabledError: 404 cv_studio_jd_disabled from any route, nothing else", () => {
  assert.equal(isJdDisabledError(err(404, "cv_studio_jd_disabled")), true);
  assert.equal(isJdDisabledError(err(404, "review_not_found")), false);
  assert.equal(isJdDisabledError(err(404, "job_not_available")), false);
  assert.equal(isJdDisabledError(err(503, "review_unavailable")), false);
  assert.equal(isJdDisabledError(err(500, "cv_studio_jd_disabled")), false);
  assert.equal(isJdDisabledError(null), false);
});

test("canShowJobCta: signed-in jobseeker behind the JD flag", () => {
  const base = { flag: true, isAuthenticated: true, role: "jobseeker" };
  assert.equal(canShowJobCta(base), true);
  assert.equal(canShowJobCta({ ...base, flag: false }), false);
  assert.equal(canShowJobCta({ ...base, isAuthenticated: false }), false);
  assert.equal(canShowJobCta({ ...base, role: "employer" }), false);
  assert.equal(canShowJobCta({ ...base, role: "admin" }), false);
  assert.equal(canShowJobCta({ ...base, role: undefined }), false);
});

test("skillCell: strong evidence, missing note only, weak may confirm", () => {
  const issue = { id: "i1" };
  const suggestion = { conflict_key: "k" };
  const ok = { applyAllowed: true, conflictDisabled: false };
  assert.deepEqual(skillCell({ status: "strong", suggestion: null, issue: null }, ok), { kind: "evidence", action: "none" });
  assert.deepEqual(skillCell({ status: "missing", suggestion, issue }, ok), { kind: "note", action: "none" });
  assert.deepEqual(skillCell({ status: "weak", suggestion, issue }, ok), { kind: "weak", action: "confirm" });
  assert.deepEqual(skillCell({ status: "weak", suggestion, issue }, { ...ok, applyAllowed: false }), { kind: "weak", action: "see_issue" });
  assert.deepEqual(skillCell({ status: "weak", suggestion: null, issue: null }, ok), { kind: "weak", action: "none" });
});

test("canApplySuggestion needs a fresh document and a supported contract", () => {
  assert.equal(canApplySuggestion({ docFresh: true, contractOk: true }), true);
  assert.equal(canApplySuggestion({ docFresh: false, contractOk: true }), false);
  assert.equal(canApplySuggestion({ docFresh: true, contractOk: false }), false);
});

test("showSkillTable only for a review with a JD", () => {
  assert.equal(showSkillTable({ jdHash: "h", jobId: null }), true);
  assert.equal(showSkillTable({ jdHash: "", jobId: UUID }), true);
  assert.equal(showSkillTable({ jdHash: "", jobId: null }), false);
  assert.equal(showSkillTable(null), false);
});

test("evidenceLinks: evidence keeps missing ids (as edited), related drops them", () => {
  const resume = { experience: [{ id: "e1", bullets: [{ id: "b1", text: "x" }] }] };
  const ev = evidenceLinks(resume, ["b1", "gone"], false);
  assert.deepEqual(ev.map((l) => [l.id, l.exists]), [["b1", true], ["gone", false]]);
  const rel = evidenceLinks(resume, ["b1", "gone"], true);
  assert.deepEqual(rel.map((l) => l.id), ["b1"]);
});

test("latestRoute and prepareJdBody pick the right route / body", () => {
  assert.equal(latestRoute({ latest: { jobId: UUID } }), "jd");
  assert.equal(latestRoute({ latest: { jdHash: "h" } }), "jd");
  assert.equal(latestRoute({ latest: null }), "plain");
  assert.equal(latestRoute(undefined), "plain");
  assert.deepEqual(prepareJdBody({ jobId: UUID, jdText: "ignored" }), { job_id: UUID });
  assert.deepEqual(prepareJdBody({ jdText: "pasted" }), { jd_text: "pasted" });
});

test("visibleError hides an aborted wait", () => {
  assert.equal(visibleError(Object.assign(new Error("a"), { name: "AbortError" })), null);
  const e = err(503, "job_unavailable");
  assert.equal(visibleError(e), e);
  assert.equal(visibleError(null), null);
});

test("backoff retries only 409 jd_processing", async () => {
  for (const e of [err(409, "jd_not_ready"), err(409, "something_else"), err(503, "job_unavailable"), err(500, "jd_processing")]) {
    let calls = 0;
    await assert.rejects(prepareWithBackoff({ request: async () => { calls += 1; throw e; }, wait: async () => {} }));
    assert.equal(calls, 1, `${e.status} ${e.code}`);
  }
  let calls = 0;
  const out = await prepareWithBackoff({ request: async () => { calls += 1; if (calls < 3) throw err(409, "jd_processing"); return "ok"; }, wait: async () => {} });
  assert.equal(out, "ok");
  assert.equal(calls, 3);
});

test("runWithJd prepares once and calls twice at most", async () => {
  let prepares = 0;
  let calls = 0;
  await assert.rejects(runWithJd({ call: async () => { calls += 1; throw err(409, "jd_not_ready"); }, prepare: async () => { prepares += 1; } }));
  assert.equal(prepares, 1);
  assert.equal(calls, 2);
  prepares = 0;
  calls = 0;
  await assert.rejects(runWithJd({ call: async () => { calls += 1; throw err(503, "job_unavailable"); }, prepare: async () => { prepares += 1; } }));
  assert.equal([prepares, calls].join(), "0,1");
});

test("hooks feed every JD error source into the turn-off", () => {
  const job = src("hooks/useStudioJob.js");
  assert.match(job, /markServerOff/);
  assert.match(job, /isJdDisabledError\(/);
  assert.match(job, /initialJdSelection\(/);
  assert.match(job, /selectJdKind\(/);
  assert.match(job, /enabled: jobFetchEnabled|jobIdIfAvailable\(/);
  const review = src("hooks/useStudioReview.js");
  assert.equal(review.match(/onJdError/g)?.length >= 4, true); // option + run + rewrite + latest effect
  assert.match(review, /latestError/);
  assert.match(review, /latestRoute\(/);
  assert.match(review, /visibleError\(/);
  const page = src("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /onJdError: source\.markServerOff/);
  assert.match(page, /rev\.reviewError \?\? rev\.latestError/);
  assert.match(src("services/studioService.js"), /prepareJdBody\(/);
});

test("job prepare errors are cleared at start and success and shown once (panel)", () => {
  const job = src("hooks/useStudioJob.js");
  const body = job.slice(job.indexOf("const prepareJob"), job.indexOf("const pasted"));
  assert.match(body, /setError\(null\)/);
  assert.match(body, /fail\(caught, false\)/);
});

test("home page uses the same availability check as the document page", () => {
  const home = src("pages/cv-studio/StudioHomePage.jsx");
  assert.match(home, /jdAvailableFrom\(\{ flag: CV_STUDIO_JD_ENABLED, capabilities: capabilities\.data \}\)/);
  assert.match(home, /jobIdIfAvailable\(/);
  assert.doesNotMatch(home, /Boolean\(jobId\)/);
});

test("picker: retry of a paste error re-analyses, cancel sits outside the disabled fieldset, real max", () => {
  const picker = src("components/cv-studio/JobSourcePicker.jsx");
  assert.match(picker, /<StudioError error=\{source\.error\} onRetry=\{analyze\}/);
  assert.match(picker, /max: MAX_JD_RETRIES/);
  assert.doesNotMatch(picker, /max: 5/);
  assert.match(picker, /onClick=\{source\.cancel\}/);
  assert.ok(picker.indexOf("jd-cancel-wait") > picker.indexOf("</fieldset>"));
});

test("components call the pure decisions", () => {
  assert.match(src("pages/public/JobDetailPage.jsx"), /canShowJobCta\(/);
  const table = src("components/cv-studio/SkillMatchTable.jsx");
  assert.match(table, /skillCell\(/);
  assert.match(table, /evidenceLinks\(/);
  const panel = src("components/cv-studio/ReviewPanel.jsx");
  assert.match(panel, /showSkillTable\(review\)/);
  assert.match(panel, /canApplySuggestion\(/);
});
