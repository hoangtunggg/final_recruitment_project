import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createStaleGuard } from "../../src/hooks/studio-guards.js";
import { ACTIONS, describeStudioError, isJdDisabled, isJdNotReady, isJdProcessing, retryAfterMsOf } from "../../src/services/studio-errors.js";
import { studioKeysFor } from "../../src/services/studio-query-keys.js";
import { normalizeReview } from "../../src/services/studio-review-shape.js";

const src = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const err = (status, code, details) => Object.assign(new Error(code), { status, code, details });
const d = (...a) => describeStudioError(err(...a));

test("JD error codes map to a key and an action", () => {
  const cases = [
    [409, "jd_processing", "errors.jdProcessing", ACTIONS.RETRY],
    [409, "jd_not_ready", "errors.jdNotReady", ACTIONS.RETRY],
    [404, "job_not_available", "errors.jobNotAvailable", ACTIONS.CHOOSE_JD_SOURCE],
    [503, "job_unavailable", "errors.jobUnavailable", ACTIONS.RETRY],
    [503, "review_unavailable", "errors.reviewUnavailable", ACTIONS.RETRY],
    [400, "invalid_jd", "errors.invalidJd", ACTIONS.CHOOSE_JD_SOURCE],
    [404, "cv_studio_jd_disabled", "errors.jdDisabled", ACTIONS.NONE],
    [422, "job_description_too_long", "errors.jobDescriptionTooLong", ACTIONS.CHOOSE_JD_SOURCE],
    [422, "job_description_too_short", "errors.jobDescriptionTooShort", ACTIONS.CHOOSE_JD_SOURCE],
  ];
  for (const [status, code, key, action] of cases) {
    const got = d(status, code);
    assert.equal(got.key, key, code);
    assert.equal(got.action, action, code);
  }
  assert.equal(ACTIONS.CHOOSE_JD_SOURCE, "choose_jd_source");
});

test("JD error helpers", () => {
  assert.equal(isJdProcessing(err(409, "jd_processing")), true);
  assert.equal(isJdProcessing(err(409, "other")), false);
  assert.equal(isJdNotReady(err(409, "jd_not_ready")), true);
  assert.equal(isJdDisabled(err(404, "cv_studio_jd_disabled")), true);
  assert.equal(isJdDisabled(err(404, "document_not_found")), false);
  const ms = (v) => retryAfterMsOf(err(409, "jd_processing", { retry_after_ms: v }));
  assert.equal(ms(2000), 2000);
  assert.equal(ms(0), 0);
  assert.equal(ms(60000), 60000);
  assert.equal(ms(60001), null);
  assert.equal(ms(-1), null);
  assert.equal(ms(1.5), null);
  assert.equal(ms("2000"), null);
  assert.equal(retryAfterMsOf(err(409, "jd_processing")), null);
});

test("review key defaults to none and carries the JD key; job key exists", () => {
  const k = studioKeysFor("u1");
  assert.deepEqual(k.review("d1", "vi"), ["cv-studio", "u1", "review", "d1", "vi", "none"]);
  assert.deepEqual(k.review("d1", "vi", "job:abc"), ["cv-studio", "u1", "review", "d1", "vi", "job:abc"]);
  assert.deepEqual(k.job("j1"), ["cv-studio", "u1", "job", "j1"]);
});

test("normalizeReview: run vs latest JD fields", () => {
  const run = normalizeReview({ review_id: "r", document_revision: 2, review: { score: 1 }, jd_hash: "h", job_id: "j" });
  assert.equal(run.jdHash, "h");
  assert.equal(run.jobId, "j");
  assert.equal(run.jdStatus, "current");
  const noJd = normalizeReview({ review_id: "r", document_revision: 2, review: { score: 1 } });
  assert.deepEqual([noJd.jdHash, noJd.jobId, noJd.jdStatus], ["", null, null]);
  const latest = normalizeReview({ review_id: "r", document_revision: 2, result: { score: 1 }, jd_hash: "h", jd_status: "stale" });
  assert.equal(latest.jdStatus, "stale");
  const unknown = normalizeReview({ review_id: "r", document_revision: 2, result: { score: 1 }, jd_status: "unknown" });
  assert.equal(unknown.jdStatus, "unknown");
});

test("stale guard drops an answer for another JD selection", () => {
  const g = createStaleGuard();
  g.setCurrent("d1", 3);
  const plain = g.ticket();
  assert.equal(g.isCurrent(plain), true);
  g.setCurrent("d1", 3, "job:a");
  assert.equal(g.isCurrent(plain), false);
  const t = g.ticket();
  assert.equal(t.jdKey, "job:a");
  assert.equal(g.isCurrent(t), true);
  g.setCurrent("d1", 3, "pasted:h");
  assert.equal(g.isCurrent(t), false);
  assert.equal(g.sameDocument(t), true);
});

test("source assertions: service, hooks, flag", async () => {
  const service = src("services/studioService.js");
  assert.match(service, /cvStudioUrl\("jd"\)/);
  assert.match(service, /latestJdQuery\(/);
  const job = src("hooks/useStudioJob.js");
  assert.match(job, /gcTime: 0/);
  assert.match(job, /prepareWithBackoff\(/);
  assert.doesNotMatch(job, /localStorage|sessionStorage|indexedDB|console\./);
  const review = src("hooks/useStudioReview.js");
  assert.match(review, /getLatestJdReview/);
  assert.match(review, /staleTime: 0/);
  assert.doesNotMatch(review, /localStorage|sessionStorage|console\./);
  const { buildFlagsFrom } = await import("../../src/components/cv-studio/cv-studio-flag.js");
  assert.equal(buildFlagsFrom({ VITE_CV_STUDIO_JD_ENABLED: "true" }).CV_STUDIO_JD_ENABLED, true, "the build still reads VITE_CV_STUDIO_JD_ENABLED");
  for (const f of ["utils/resume-studio/jd-model.js", "utils/resume-studio/skill-match-model.js", "hooks/useStudioJob.js"])
    assert.ok(src(f).split("\n").length < 200, f);
});
