import assert from "node:assert/strict";
import { test } from "node:test";
import { InterviewApiError } from "../../src/services/interview-api-error.js";
import { ACTIONS, currentRevisionOf, describeStudioError, isStudioRetryable } from "../../src/services/studio-errors.js";

const err = (status, code, details) => new InterviewApiError(`HTTP ${status}`, { status, code, details });
const d = (...args) => describeStudioError(err(...args));

test("409 revision conflict carries current_revision, or says only that a newer version exists", () => {
  const known = d(409, "document_revision_conflict", { current_revision: 4 });
  assert.equal(known.key, "errors.revisionConflict");
  assert.deepEqual(known.params, { revision: 4 });
  assert.equal(known.action, ACTIONS.RELOAD_DOCUMENT);
  assert.equal(d(409, "document_revision_conflict").key, "errors.revisionConflictUnknown");
  assert.equal(d(409, "document_revision_conflict", { current_revision: "x" }).key, "errors.revisionConflictUnknown");
  assert.equal(currentRevisionOf(err(409, "document_revision_conflict", { current_revision: 0 })), null);
});

test("413 / 415 / 422 map to file or content problems", () => {
  assert.equal(d(413, "document_too_large").key, "errors.documentTooLarge");
  assert.equal(d(413, "document_too_large").action, ACTIONS.SHORTEN_CONTENT);
  assert.equal(d(413, "cv_too_large", { limit: "bytes" }).key, "errors.cvTooLarge");
  assert.equal(d(413, "cv_too_large", { limit: "pages" }).key, "errors.cvTooManyPages");
  assert.equal(d(413, "cv_too_large").action, ACTIONS.CHOOSE_OTHER_FILE);
  for (const reason of ["unsupported", "password_protected", "macro_enabled", "legacy_doc", "unsupported_encoding", "embedded_object"]) {
    assert.equal(d(415, "cv_invalid_format", { reason }).key, `errors.cvInvalidFormat.${reason}`);
  }
  assert.equal(d(415, "cv_invalid_format", { reason: "weird" }).key, "errors.cvInvalidFormat.unsupported");
  assert.equal(d(415, "cv_invalid_format").key, "errors.cvInvalidFormat.unsupported");
  assert.equal(d(422, "not_a_resume").key, "errors.notAResume");
  assert.equal(d(422, "cv_unreadable").key, "errors.cvUnreadable");
  assert.equal(d(422, "invalid_request").key, "errors.invalidRequest");
});

test("quota, consent, disabled", () => {
  assert.equal(d(429, "cv_studio_quota_exceeded").action, ACTIONS.WAIT);
  assert.equal(d(403, "consent_required").action, ACTIONS.GRANT_CONSENT);
  assert.equal(d(409, "notice_version_outdated").action, ACTIONS.REFRESH_CONSENT);
  assert.equal(d(404, "cv_studio_disabled").key, "errors.disabled");
  assert.equal(d(404, "feature_disabled").key, "errors.disabled");
});

test("503 codes ask to retry; plain statuses fall back", () => {
  assert.equal(d(503, "consent_unavailable").key, "errors.consentUnavailable");
  assert.equal(d(503, "contract_version_mismatch").key, "errors.versionMismatch");
  assert.equal(d(503, "resume_busy").key, "errors.busy");
  for (const c of ["consent_unavailable", "contract_version_mismatch", "resume_busy"]) assert.equal(d(503, c).action, ACTIONS.RETRY);
  assert.equal(d(502, "upstream_response_too_large").key, "errors.upstream");
  assert.equal(d(503, "misconfigured").key, "errors.upstream");
  assert.equal(d(504).key, "errors.timeout");
  assert.equal(d(404).key, "errors.documentNotFound");
  assert.equal(d(404).action, ACTIONS.BACK_TO_LIST);
  assert.equal(d(500).key, "errors.generic");
});

test("401, network, unknown values", () => {
  assert.equal(d(401).action, ACTIONS.RELOGIN);
  assert.equal(describeStudioError(new TypeError("Failed to fetch")).key, "errors.network");
  assert.equal(describeStudioError(undefined).key, "errors.generic");
  assert.equal(describeStudioError(new Error("x")).action, ACTIONS.RETRY);
  assert.equal(describeStudioError(new InterviewApiError("cut", { stream: true })).key, "errors.network");
});

test("retryable helper", () => {
  assert.equal(isStudioRetryable(err(503, "resume_busy")), true);
  assert.equal(isStudioRetryable(new TypeError("x")), true);
  assert.equal(isStudioRetryable(err(409, "document_revision_conflict")), false);
  assert.equal(isStudioRetryable(err(429, "cv_studio_quota_exceeded")), false);
});
