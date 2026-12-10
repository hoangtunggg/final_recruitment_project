// The stored-review route and the run-review route answer with slightly different bodies:
//   run:    {review_id, document_revision, review}
//   latest: {review_id, document_revision, degraded, result, document_stale, jd_status}
// The hooks expose one shape: {reviewId, documentRevision, result, degraded, documentStale, jdStatus}.
export function normalizeReview(data) {
  if (!data || typeof data !== "object") return null;
  const result = data.review ?? data.result ?? null;
  if (!result) return null;
  return {
    reviewId: data.review_id ?? null,
    documentRevision: data.document_revision ?? null,
    result,
    degraded: Boolean(data.degraded ?? result.degraded ?? result.flags?.degraded),
    documentStale: Boolean(data.document_stale),
    jdStatus: data.jd_status ?? null,
  };
}
