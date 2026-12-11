// The stored-review route and the run-review route answer with slightly different bodies:
//   run:    {review_id, document_revision, review, jd_hash?, job_id?}
//   latest: {review_id, document_revision, degraded, result, document_stale, jd_status, jd_hash?, job_id?}
// The hooks expose one shape: {reviewId, documentRevision, result, degraded, documentStale, jdStatus, jdHash, jobId}.
// A run with a JD is current by construction (no jd_status in the answer).
export function normalizeReview(data) {
  if (!data || typeof data !== "object") return null;
  const result = data.review ?? data.result ?? null;
  if (!result) return null;
  if (result.score_basis === "not_scored") return null; // a section answer is never a whole-CV review
  return {
    reviewId: data.review_id ?? null,
    documentRevision: data.document_revision ?? null,
    result,
    degraded: Boolean(data.degraded ?? result.degraded ?? result.flags?.degraded),
    documentStale: Boolean(data.document_stale),
    jdStatus: data.jd_status ?? (data.review && data.jd_hash ? "current" : null),
    jdHash: typeof data.jd_hash === "string" ? data.jd_hash : "",
    jobId: data.job_id ?? null,
  };
}
