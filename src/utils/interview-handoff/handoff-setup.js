// Interview setup side of the handoff: `?reviewId=` parsing, notice state, X-Handoff-Status and start-error actions.
// Pure module (no React, no browser APIs).
import { handoffNoticeStatus } from "../resume-studio/consent-notice.js";
import { lowerUuid } from "./handoff-entry.js";

/** `{jobId, reviewId}` from `/interview?...`: each is a lower-case uuid or null (junk is ignored). */
export const parseHandoffParams = (searchParams) => ({
  jobId: lowerUuid(searchParams?.get?.("jobId")),
  reviewId: lowerUuid(searchParams?.get?.("reviewId")),
});

/**
 * loading | unavailable | needs_studio_consent | needs_consent | outdated | ready | removed
 * `removed` also covers "no review id in the URL": nothing to show.
 */
export function handoffNoticeState({ reviewId, removed, loading, failed, capabilities, studioConsent, handoffConsent }) {
  if (!reviewId || removed) return "removed";
  if (loading) return "loading";
  if (failed || capabilities?.features?.interview_handoff !== true || handoffConsent?.available === false) return "unavailable";
  if (studioConsent?.granted !== true) return "needs_studio_consent";
  if (handoffNoticeStatus(handoffConsent) === "outdated") return "outdated";
  return handoffConsent?.granted === true ? "ready" : "needs_consent";
}

/** Continue stays blocked until the user agrees or removes the handoff (never a silent start without it). */
export const handoffBlocking = (state) => ["loading", "needs_studio_consent", "needs_consent", "outdated"].includes(state);

/** "unavailable" when the start answered `X-Handoff-Status: unavailable` (started without the review), else null. */
export const handoffStatusOf = (headers) => (headers?.get?.("x-handoff-status") === "unavailable" ? "unavailable" : null);

const ACTIONS = {
  handoff_consent_required: "consent",
  handoff_review_not_found: "remove",
  review_stale: "review_again",
  handoff_job_mismatch: "remove",
  invalid_handoff: "remove",
  handoff_retry_mismatch: "retry",
  handoff_check_unavailable: "retry",
};

/** `{code, reason, action}` for a start failure caused by the handoff, else null. `reason` is a short code or null. */
export function handoffErrorOf(error) {
  const code = error?.code;
  if (!Object.hasOwn(ACTIONS, code)) return null;
  const reason = error?.details?.reason;
  return { code, reason: typeof reason === "string" && /^[a-z_]{1,40}$/.test(reason) ? reason : null, action: ACTIONS[code] };
}
