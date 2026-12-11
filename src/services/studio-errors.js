// Turns a CV Studio API / network failure into a descriptor the UI translates when it renders:
//   { key, params, action, tone: "error", status, code }
//   key    = i18n key in the `cvStudio` namespace
//   action = what the screen should offer next (see ACTIONS)
// Descriptors, not strings, so a language switch while a message is on screen still re-translates it.
// Pure module (no React, no browser APIs): unit tested with node --test.

export const ACTIONS = Object.freeze({
  RELOGIN: "relogin", // 401: send the user to the login screen
  GRANT_CONSENT: "grant_consent", // 403 consent_required: show the consent panel
  REFRESH_CONSENT: "refresh_consent", // notice text changed: reload the notice, ask again
  RELOAD_DOCUMENT: "reload_document", // 409: offer "load latest" + "copy my local text"
  CHOOSE_OTHER_FILE: "choose_other_file", // the file itself is the problem
  SHORTEN_CONTENT: "shorten_content", // the document is too big to save
  RETRY: "retry", // temporary: the same request may work soon
  WAIT: "wait", // daily quota: nothing to retry today
  BACK_TO_LIST: "back_to_list", // document gone / not yours
  REVIEW_AGAIN: "review_again",
  CHOOSE_JD_SOURCE: "choose_jd_source", // the job / pasted JD is the problem: pick another source
  NONE: "none",
});

const CV_FORMAT_REASONS = new Set(["unsupported", "password_protected", "macro_enabled", "legacy_doc", "unsupported_encoding", "embedded_object"]);

/** The server's current revision of a document after a 409, or null when the body did not say. */
export function currentRevisionOf(error) {
  const value = error?.details?.current_revision;
  return Number.isInteger(value) && value >= 1 ? value : null;
}

/** True for 409 document_revision_conflict. */
export const isRevisionConflict = (error) => error?.code === "document_revision_conflict";

/** True when the user's session token is rejected. */
export const isStudioUnauthorized = (error) => error?.status === 401;

/** True when sending the same request again may succeed (network cut, 5xx, busy). */
export const isStudioRetryable = (error) =>
  error?.name === "TypeError" ||
  error instanceof TypeError ||
  error?.code === "resume_busy" ||
  error?.code === "consent_unavailable" ||
  (error?.status ?? 500) >= 500;

/** True for 409 jd_processing (the job's JD is being analysed: wait and ask again). */
export const isJdProcessing = (error) => error?.status === 409 && error?.code === "jd_processing";
/** True for 409 jd_not_ready (the job's JD must be prepared with POST /jd first). */
export const isJdNotReady = (error) => error?.code === "jd_not_ready";
/** True for 404 cv_studio_jd_disabled (server-side JD flag is off). */
export const isJdDisabled = (error) => error?.code === "cv_studio_jd_disabled";

/** True for 404 cv_studio_section_review_disabled (the server-side flag is off). */
export const isSectionReviewDisabled = (error) => error?.status === 404 && error?.code === "cv_studio_section_review_disabled";

/** True for 404 cv_studio_hints_disabled (the server-side flag is off). */
export const isHintsDisabled = (error) => error?.status === 404 && error?.code === "cv_studio_hints_disabled";

/** True for 404 consent_purpose_unavailable (the interview_handoff purpose is off on the server). */
export const isHandoffUnavailable = (error) => error?.status === 404 && error?.code === "consent_purpose_unavailable";

/** Server's `details.retry_after_ms` as an integer 0..60000, else null. */
export function retryAfterMsOf(error) {
  const value = error?.details?.retry_after_ms;
  return Number.isInteger(value) && value >= 0 && value <= 60000 ? value : null;
}

// code -> [i18n key, action]; checked after the status-specific rules below.
const BY_CODE = {
  cv_studio_disabled: ["errors.disabled", ACTIONS.NONE],
  feature_disabled: ["errors.disabled", ACTIONS.NONE],
  consent_required: ["errors.consentRequired", ACTIONS.GRANT_CONSENT],
  notice_version_outdated: ["errors.noticeOutdated", ACTIONS.REFRESH_CONSENT],
  consent_purpose_unavailable: ["errors.disabled", ACTIONS.NONE],
  document_not_found: ["errors.documentNotFound", ACTIONS.BACK_TO_LIST],
  document_limit_reached: ["errors.documentLimit", ACTIONS.NONE],
  document_too_large: ["errors.documentTooLarge", ACTIONS.SHORTEN_CONTENT],
  cv_too_large: ["errors.cvTooLarge", ACTIONS.CHOOSE_OTHER_FILE],
  not_a_resume: ["errors.notAResume", ACTIONS.CHOOSE_OTHER_FILE],
  cv_unreadable: ["errors.cvUnreadable", ACTIONS.CHOOSE_OTHER_FILE],
  cv_studio_quota_exceeded: ["errors.quotaExceeded", ACTIONS.WAIT],
  consent_unavailable: ["errors.consentUnavailable", ACTIONS.RETRY],
  contract_version_mismatch: ["errors.versionMismatch", ACTIONS.RETRY],
  resume_busy: ["errors.busy", ACTIONS.RETRY],
  upstream_response_too_large: ["errors.upstream", ACTIONS.RETRY],
  invalid_request: ["errors.invalidRequest", ACTIONS.NONE],
  invalid_document: ["errors.invalidDocument", ACTIONS.NONE],
  review_not_found: ["errors.reviewMissing", ACTIONS.REVIEW_AGAIN],
  jd_processing: ["errors.jdProcessing", ACTIONS.RETRY],
  jd_not_ready: ["errors.jdNotReady", ACTIONS.RETRY],
  job_not_available: ["errors.jobNotAvailable", ACTIONS.CHOOSE_JD_SOURCE],
  job_unavailable: ["errors.jobUnavailable", ACTIONS.RETRY],
  review_unavailable: ["errors.reviewUnavailable", ACTIONS.RETRY],
  invalid_jd: ["errors.invalidJd", ACTIONS.CHOOSE_JD_SOURCE],
  cv_studio_jd_disabled: ["errors.jdDisabled", ACTIONS.NONE],
  job_description_too_long: ["errors.jobDescriptionTooLong", ACTIONS.CHOOSE_JD_SOURCE],
  job_description_too_short: ["errors.jobDescriptionTooShort", ACTIONS.CHOOSE_JD_SOURCE],
  cv_studio_section_review_disabled: ["errors.sectionReviewDisabled", ACTIONS.NONE],
  cv_studio_hints_disabled: ["errors.hintsDisabled", ACTIONS.NONE],
  hints_revision_changed: ["hints.revisionChanged", ACTIONS.NONE], // answer written for another revision (client side)
  item_not_found: ["errors.itemNotFound", ACTIONS.NONE],
  request_too_large: ["errors.requestTooLarge", ACTIONS.NONE],
  ai_bad_response: ["errors.upstream", ACTIONS.RETRY],
  ai_unavailable: ["errors.upstream", ACTIONS.RETRY],
  ai_timeout: ["errors.timeout", ACTIONS.RETRY],
};

/**
 * @param {unknown} error caught error (InterviewApiError, TypeError from fetch, anything else)
 * @returns {{key: string, params: object, action: string, tone: "error", status?: number, code?: string}}
 */
export function describeStudioError(error) {
  const status = error?.status;
  const code = error?.code;
  const make = (key, action, params = {}) => ({ key, params, action, tone: "error", status, code });

  if (isStudioUnauthorized(error)) return make("errors.sessionExpired", ACTIONS.RELOGIN);
  if (error instanceof TypeError) return make("errors.network", ACTIONS.RETRY);
  if (error?.stream) return make("errors.network", ACTIONS.RETRY);

  if (code === "document_revision_conflict") {
    const current = currentRevisionOf(error);
    return current === null
      ? make("errors.revisionConflictUnknown", ACTIONS.RELOAD_DOCUMENT)
      : make("errors.revisionConflict", ACTIONS.RELOAD_DOCUMENT, { revision: current });
  }
  if (code === "cv_invalid_format") {
    const reason = error?.details?.reason;
    const known = CV_FORMAT_REASONS.has(reason) ? reason : "unsupported";
    return make(`errors.cvInvalidFormat.${known}`, ACTIONS.CHOOSE_OTHER_FILE);
  }
  if (code === "cv_too_large") {
    const limit = error?.details?.limit; // "bytes" | "pages" | "lines" | "text" (text formats) | "pixels" (image)
    const key = limit === "pixels" ? "errors.cvImageTooLarge" : limit === "pages" ? "errors.cvTooManyPages" : limit === "lines" || limit === "text" ? "errors.cvTooMuchText" : "errors.cvTooLarge";
    return make(key, ACTIONS.CHOOSE_OTHER_FILE);
  }
  if (code === "cv_unreadable") {
    const reason = error?.details?.reason; // "ocr_failed" | "ocr_timeout" (images / scans); other reasons keep the generic text
    if (reason === "ocr_failed") return make("errors.cvUnreadableOcr.failed", ACTIONS.CHOOSE_OTHER_FILE);
    if (reason === "ocr_timeout") return make("errors.cvUnreadableOcr.timeout", ACTIONS.CHOOSE_OTHER_FILE);
  }
  if (BY_CODE[code]) return make(...BY_CODE[code]);

  // No (known) code: fall back to the HTTP status.
  if (status === 404) return make("errors.documentNotFound", ACTIONS.BACK_TO_LIST);
  if (status === 413) return make("errors.documentTooLarge", ACTIONS.SHORTEN_CONTENT);
  if (status === 415) return make("errors.cvInvalidFormat.unsupported", ACTIONS.CHOOSE_OTHER_FILE);
  if (status === 429) return make("errors.quotaExceeded", ACTIONS.WAIT);
  if (status === 504) return make("errors.timeout", ACTIONS.RETRY);
  if (status === 502 || status === 503) return make("errors.upstream", ACTIONS.RETRY);
  return make("errors.generic", ACTIONS.RETRY);
}
