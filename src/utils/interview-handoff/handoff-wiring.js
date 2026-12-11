// Small decisions the interview-handoff hooks and components take, kept pure so node --test can pin each one.
// (No React, no browser APIs.)
import { isUuid } from "./handoff-entry.js";
import { handoffErrorOf, handoffStatusOf } from "./handoff-setup.js";

/** `?reviewId=` is ignored (null) unless the build flag is on. */
export const handoffReviewIdFor = ({ flag, reviewId }) => (flag && reviewId ? reviewId : null);

/** The setup notice reads capabilities + consents only for a review id that was not removed (and, when given, with the flag on). */
export const handoffQueriesEnabled = ({ flag = true, reviewId, removed }) => Boolean(flag) && Boolean(reviewId) && !removed;

/** CV Studio home: the handoff consent is read when the flag is on and cv_studio is granted. */
export const homeHandoffEnabled = ({ flag, granted }) => Boolean(flag) && granted === true;

/** CV Studio home: the "interview handoff: granted" line shows only when the flag is on and the consent is granted. */
export const homeHandoffGranted = ({ flag, consent }) => Boolean(flag) && consent?.granted === true;

/** The id the start request may carry: only a ready notice (both consents granted) with a valid uuid. */
export const startHandoffState = ({ state, reviewId }) => (state === "ready" && isUuid(reviewId) ? reviewId : null);

/** A failed job fetch blocks Continue only while the handoff is active (the start would be a job mismatch). */
export const handoffJobFailed = ({ state, jobId, jobState }) =>
  Boolean(state) && !["removed", "unavailable"].includes(state) && Boolean(jobId) && jobState === "failed";

/** Re-read the consents after a grant (also a failed one: 409 outdated) and after a revoke that worked. */
export const shouldRefreshHandoffConsent = (action, outcome) => action === "grant" || (action === "revoke" && outcome === "success");

/** The last start was refused for consent reasons: the notice reads the consents again. */
export const refreshAfterStartError = (error) => error?.action === "consent";

/** The start error sends the user back to CV Studio: the review is old, or it no longer exists. */
export const startErrorStudioLink = (error) => error?.action === "review_again" || error?.code === "handoff_review_not_found";

/**
 * "unavailable" when the start answered `X-Handoff-Status: unavailable` AND sent a review id. The backend answers it
 * also when its own handoff flag is off, so the "started without the review" line shows in that case too.
 */
export const startNoticeFromResponse = ({ body, headers }) => (body?.handoff_review_id ? handoffStatusOf(headers) : null);

/** Options of the start request: `onResponse` is set only when the body carries a review id. */
export const startRequestOptions = (body, onNotice) => ({
  onResponse: body?.handoff_review_id ? (response) => onNotice(startNoticeFromResponse({ body, headers: response?.headers })) : undefined,
});

/** Only the first question (start) reads the response headers. */
export const responseHandlerForKind = (kind, onResponse) => (kind === "start" ? onResponse : undefined);

/** The "started without the review" line shows only for the status set by a start response. */
export const startNoticeVisible = (status) => status === "unavailable";

/** Start-failure descriptor + the handoff action (`handoffErrorOf`), or null when the failure is not about the handoff. */
export const withHandoff = (descriptor, error) => ({ ...descriptor, handoff: handoffErrorOf(error) });
