import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InterviewApiError } from "../../src/services/interview-api-error.js";
import { ACTIONS, describeStudioError, isSectionReviewDisabled } from "../../src/services/studio-errors.js";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const err = (status, code) => new InterviewApiError(`HTTP ${status}`, { status, code });
const d = (status, code) => describeStudioError(err(status, code));

test("new error codes map to a key and an action", () => {
  const table = [
    [404, "cv_studio_section_review_disabled", "errors.sectionReviewDisabled", ACTIONS.NONE],
    [422, "item_not_found", "errors.itemNotFound", ACTIONS.NONE],
    [413, "request_too_large", "errors.requestTooLarge", ACTIONS.NONE],
    [502, "ai_bad_response", "errors.upstream", ACTIONS.RETRY],
    [503, "ai_unavailable", "errors.upstream", ACTIONS.RETRY],
    [504, "ai_timeout", "errors.timeout", ACTIONS.RETRY],
    [403, "consent_required", "errors.consentRequired", ACTIONS.GRANT_CONSENT],
  ];
  for (const [status, code, key, action] of table) {
    const out = d(status, code);
    assert.deepEqual([out.key, out.action, out.code], [key, action, code], code);
  }
});

test("descriptors never carry CV text or the server message", () => {
  const e = new InterviewApiError("SECRET-FACT-TEXT", { status: 422, code: "invalid_request", details: { text: "SECRET-FACT-TEXT" } });
  assert.equal(JSON.stringify(describeStudioError(e)).includes("SECRET"), false);
});

test("disabled helpers need status 404 and the exact code", () => {
  assert.equal(isSectionReviewDisabled(err(404, "cv_studio_section_review_disabled")), true);
  assert.equal(isSectionReviewDisabled(err(500, "cv_studio_section_review_disabled")), false);
  assert.equal(isSectionReviewDisabled(null), false);
});

test("studioService posts the section review body built by the pure models", () => {
  const svc = src("services/studioService.js");
  assert.match(svc, /documents\/\$\{id\(documentId\)\}\/review`[\s\S]{0,120}sectionReviewBody\(/);
  assert.match(svc, /reviewSection:/);
  assert.doesNotMatch(svc, /generate/i);
});

test("the section review flag is read from the VITE name the backend defines and needs the studio flag", async () => {
  const flag = src("components/cv-studio/cv-studio-flag.js");
  const { buildFlagsFrom, resolveFlags } = await import("../../src/components/cv-studio/cv-studio-flag.js");
  const build = buildFlagsFrom({ VITE_CV_STUDIO_ENABLED: "true", VITE_CV_STUDIO_SECTION_REVIEW_ENABLED: "true" });
  assert.equal(resolveFlags(build, null).CV_STUDIO_SECTION_REVIEW_ENABLED, true);
  assert.equal(resolveFlags({ ...build, CV_STUDIO_ENABLED: false }, null).CV_STUDIO_SECTION_REVIEW_ENABLED, false, "needs the studio flag");
  assert.doesNotMatch(flag, /GENERATE/);
  assert.doesNotMatch(flag, /SCRATCH/);
});

test("section review never reaches storage, logs or scores", () => {
  assert.match(src("utils/resume-studio/run-slot.js"), /new AbortController\(\)/);
  const review = src("hooks/useSectionReview.js");
  assert.match(review, /enabled: false/);
  assert.match(review, /useEffect\(\(\) => \{[^]*?return \(\) => \{[^]*?mine\.abort\(\)/, "document / revision change and unmount abort the call");
  assert.match(review, /reviewSection\([^)]*job\.signal\)/);
  assert.match(review, /canStartSection\(/);
  assert.doesNotMatch(review, /useMutation|localStorage|sessionStorage|console\.|fit_score|sub_scores|score_basis|ScoreBreakdown|impactPoints|\/100/);
  assert.doesNotMatch(review, /useEffect\([^]*?\brun\(/);
  const svc = src("services/studioService.js");
  assert.doesNotMatch(svc, /localStorage|sessionStorage|console\./);
});

test("useSuggestionFlow keeps the origin of a request", () => {
  const flow = src("hooks/useSuggestionFlow.js");
  assert.match(flow, /origin/);
  assert.doesNotMatch(flow, /sources|tokens|planner/);
  assert.match(flow, /request = useCallback\(\s*\(suggestion, \{ origin/);
});

test("no CV text is part of any query key", () => {
  const keys = src("services/studio-query-keys.js");
  assert.doesNotMatch(keys, /generate|fact|hint/i);
  assert.match(keys, /sectionReview:/);
});
