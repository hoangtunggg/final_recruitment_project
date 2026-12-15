// GET /documents/:id/reviews/latest?job_id=|jd_hash=&ui_language=: the newest stored review for one JD. Reads only: no consent
// check, no quota, no LLM (the only ai-service call possible is GET capabilities, for the extractor version). resume-service
// answers 404 when the document is not the caller's, so the owner check is its.
const { isUuid, runtimeSettings } = require("@jobportal/service-kit");
const { findLatestReview, ResumeUnavailable } = require("./resume-client");
const { currentJobJd } = require("./jd-selection");
const { jdStatus } = require("./review-freshness");
const { failure, success } = require("./failure");

const HASH = /^[0-9a-f]{64}$/;
const invalid = (message) => failure(400, "invalid_request", message);

function parseQuery(query) {
  const { job_id: jobId, jd_hash: jdHashValue, ui_language: language } = query;
  if ((jobId === undefined) === (jdHashValue === undefined)) return invalid("Send exactly one of job_id or jd_hash");
  if (jobId !== undefined && !(typeof jobId === "string" && isUuid(jobId))) return invalid("job_id must be a uuid");
  if (jdHashValue !== undefined && !(typeof jdHashValue === "string" && HASH.test(jdHashValue))) return invalid("jd_hash must be 64 hex characters");
  if (language !== undefined && language !== "vi" && language !== "en") return invalid("ui_language must be vi or en");
  return { jobId: jobId?.toLowerCase(), jdHash: jdHashValue, language };
}

async function latestReview({ pool, store, jobs, userId, documentId, query, ctx, signal }) {
  if (!runtimeSettings.get("cv_studio.jd.enabled")) return failure(404, "cv_studio_jd_disabled", "JD analysis is not available");
  if (!isUuid(documentId)) return failure(404, "document_not_found", "Document not found");
  const input = parseQuery(query);
  if (input.status) return input;
  let found;
  try { found = await findLatestReview({ user_id: userId, document_id: documentId, ...(input.jobId ? { job_id: input.jobId } : { jd_hash: input.jdHash }), ...(input.language ? { ui_language: input.language } : {}) }, ctx); } catch (error) {
    if (!(error instanceof ResumeUnavailable)) throw error;
    return failure(503, "review_unavailable", "The review could not be loaded; try again");
  }
  if (found.failure) return found.failure;
  const { current_revision: currentRevision, ...review } = found.data;
  const resolveJobJd = (jobId) => currentJobJd({ store, jobs, pool, jobId, ctx, signal });
  const status = await jdStatus(review, { requestedJdHash: input.jdHash, resolveJobJd });
  return success({ ...review, document_stale: review.document_revision !== currentRevision, jd_status: status });
}

module.exports = { latestReview };
