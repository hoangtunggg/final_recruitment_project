import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { InterviewApiError } from "../../src/services/interview-api-error.js";
import { ACTIONS, describeStudioError, isGenerateDisabled, isSectionReviewDisabled } from "../../src/services/studio-errors.js";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const err = (status, code) => new InterviewApiError(`HTTP ${status}`, { status, code });
const d = (status, code) => describeStudioError(err(status, code));

test("new error codes map to a key and an action", () => {
  const table = [
    [404, "cv_studio_section_review_disabled", "errors.sectionReviewDisabled", ACTIONS.NONE],
    [404, "cv_studio_generate_disabled", "errors.generateDisabled", ACTIONS.NONE],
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

test("descriptors never carry fact text or the server message", () => {
  const e = new InterviewApiError("SECRET-FACT-TEXT", { status: 422, code: "invalid_request", details: { text: "SECRET-FACT-TEXT" } });
  assert.equal(JSON.stringify(describeStudioError(e)).includes("SECRET"), false);
});

test("disabled helpers need status 404 and the exact code", () => {
  assert.equal(isGenerateDisabled(err(404, "cv_studio_generate_disabled")), true);
  assert.equal(isGenerateDisabled(err(500, "cv_studio_generate_disabled")), false);
  assert.equal(isGenerateDisabled(err(404, "cv_studio_section_review_disabled")), false);
  assert.equal(isGenerateDisabled(null), false);
  assert.equal(isSectionReviewDisabled(err(404, "cv_studio_section_review_disabled")), true);
  assert.equal(isSectionReviewDisabled(err(404, "cv_studio_generate_disabled")), false);
});

test("studioService posts the section review and generate bodies built by the pure models", () => {
  const svc = src("services/studioService.js");
  assert.match(svc, /documents\/\$\{id\(documentId\)\}\/generate`[\s\S]{0,80}generateBody\(/);
  assert.match(svc, /documents\/\$\{id\(documentId\)\}\/review`[\s\S]{0,120}sectionReviewBody\(/);
  assert.match(svc, /reviewSection:/);
  assert.match(svc, /generateText:/);
});

test("both frontend flags are read from the VITE names the backend defines and need the studio flag", () => {
  const flag = src("components/cv-studio/cv-studio-flag.js");
  assert.match(flag, /CV_STUDIO_SECTION_REVIEW_ENABLED = CV_STUDIO_ENABLED && import\.meta\.env\.VITE_CV_STUDIO_SECTION_REVIEW_ENABLED === "true"/);
  assert.match(flag, /CV_STUDIO_GENERATE_ENABLED = CV_STUDIO_ENABLED && import\.meta\.env\.VITE_CV_STUDIO_GENERATE_ENABLED === "true"/);
  assert.doesNotMatch(flag, /SCRATCH/);
});

test("facts never reach storage, the query cache, logs or toasts", () => {
  const hook = src("hooks/useStudioGenerate.js");
  assert.doesNotMatch(hook, /useMutation|queryKey|localStorage|sessionStorage|indexedDB|console\.|toast|setQueryData|navigate/);
  assert.match(src("utils/resume-studio/generate-flow.js"), /new AbortController\(\)/);
  assert.match(hook, /slot\.current\.abort\(\)/);
  assert.match(hook, /useEffect\(\(\) => \(\) => slot\.current\.dispose\(\), \[\]\)/, "leaving the page stops the call");
  assert.match(hook, /answerAction\(/);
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

test("useSuggestionFlow keeps the origin and the sources of a request", () => {
  const flow = src("hooks/useSuggestionFlow.js");
  assert.match(flow, /origin/);
  assert.match(flow, /sources/);
  assert.match(flow, /request = useCallback\(\s*\(suggestion, \{ origin/);
});

test("generated facts are not part of any query key", () => {
  const keys = src("services/studio-query-keys.js");
  assert.doesNotMatch(keys, /generate|fact/i);
  assert.match(keys, /sectionReview:/);
});
