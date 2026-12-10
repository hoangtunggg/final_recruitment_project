// "Luyện phỏng vấn từ kết quả này": when the CV Studio button shows, whether it is enabled, and where it goes.
// Pure module (no React, no browser APIs). The link carries two uuids and nothing else: never CV / review content.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value) => typeof value === "string" && UUID.test(value);
export const lowerUuid = (value) => (isUuid(value) ? value.toLowerCase() : null);

/** `/interview?jobId=<uuid>&reviewId=<uuid>`; `jobId` only when given and valid; null without a valid review id. */
export function interviewHandoffUrl(input) {
  const reviewId = lowerUuid(input?.reviewId);
  if (!reviewId) return null;
  const params = new URLSearchParams();
  const jobId = lowerUuid(input?.jobId);
  if (jobId) params.set("jobId", jobId);
  params.set("reviewId", reviewId);
  return `/interview?${params.toString()}`;
}

const HIDDEN = Object.freeze({ show: false, enabled: false, reason: null, to: null });
const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** The review predates the feature: no handoff block, or made by another review version than the AI service runs. */
function needsReviewAgain(review, capabilities) {
  if (!isPlainObject(review.result?.interview_handoff)) return true;
  const mine = review.result?.review_version;
  const current = capabilities?.review_version;
  return typeof mine === "string" && typeof current === "string" && mine !== current;
}

/**
 * @param {{flag, capabilities, review, docFresh, dirty, running}} input `review` is the normalized review of the page.
 * @returns {{show: boolean, enabled: boolean, reason: string|null, to: string|null}}
 */
export function handoffEntry(input) {
  const { flag, capabilities, review, docFresh, dirty, running } = input ?? {};
  if (!flag || capabilities?.features?.interview_handoff !== true || !review || !isUuid(review.reviewId)) return HIDDEN;
  const off = (reason) => ({ show: true, enabled: false, reason, to: null });
  if (running) return off("running");
  if (dirty) return off("dirty");
  if (!docFresh) return off("document_stale");
  if (review.jdStatus === "stale") return off("jd_stale");
  if (review.jdStatus === "unknown") return off("jd_unknown");
  if (needsReviewAgain(review, capabilities)) return off("review_again");
  return { show: true, enabled: true, reason: null, to: interviewHandoffUrl({ reviewId: review.reviewId, jobId: review.jobId }) };
}
