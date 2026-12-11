// Step 2 of POST /ai/start with a review: may this user start an interview from this saved review?
// Resolves { ok: { handoff, documentId, consents } } | { failure: {status, body} } | { unavailable: true } | { aborted: true }. Never throws.
// "unavailable" = it could not be told (resume-service / ai-service / job-service down, JD unknown, AI feature off): never a guess.
// The handoff sent to ai-service is copied from the STORED review only; nothing here logs or returns review content.
const { failure } = require("./failure");
const { ResumeUnavailable } = require("./resume-client");
const { jdStatus } = require("./review-freshness");

const stale = (reason) => failure(409, "review_stale", "The CV review is out of date; review the CV again", { reason });
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);

// `deps`: resume { getConsents, getHandoffReview }, ai { getReviewVersion, getHandoffFeature }, currentJobJd(jobId).
async function checkHandoff({ userId, reviewId, jobId, ctx, signal, deps }) {
  try {
    const found = await deps.resume.getHandoffReview(reviewId, userId, ctx);
    if (found.notFound) return { failure: failure(404, "handoff_review_not_found", "Review not found") };
    const review = found.review;
    const consents = await deps.resume.getConsents(userId, ctx);
    const missing = ["cv_studio", "interview_handoff"].filter((purpose) => !consents[purpose].granted);
    if (missing.length) return { failure: failure(403, "handoff_consent_required", "Consent is required to use the CV review in an interview", { missing }) };
    if (review.document_revision !== review.current_revision) return { failure: stale("document_changed") };
    const feature = await deps.ai.getHandoffFeature(signal, ctx.requestId);
    if (feature.aborted) return { aborted: true };
    if (feature.failure || feature.enabled !== true) return { unavailable: true };
    const version = await deps.ai.getReviewVersion(signal, ctx.requestId);
    if (version.aborted) return { aborted: true };
    if (version.failure) return { unavailable: true };
    if (version.version !== review.review_version) return { failure: stale("review_version") };
    if (!isObject(review.interview_handoff)) return { failure: stale("no_handoff") };
    const pasted = !review.job_id && review.jd_hash !== "";
    if ((review.job_id && jobId !== review.job_id) || (pasted && jobId !== null)) {
      return { failure: failure(409, "handoff_job_mismatch", "The CV review was made for another job description") };
    }
    const status = await jdStatus(review, { resolveJobJd: (id) => deps.currentJobJd(id, signal) });
    if (status === "stale") return { failure: stale("jd_changed") };
    if (status === "unknown") return { unavailable: true };
    const need = [consents.cv_studio, consents.interview_handoff];
    if (need.some((c) => typeof c.granted_at !== "string" || !Number.isFinite(Date.parse(c.granted_at)) || typeof c.notice_version !== "string")) return { unavailable: true };
    const stored = review.interview_handoff;
    const handoff = { skills_strong: list(stored.skills_strong), skills_weak: list(stored.skills_weak), skills_missing: list(stored.skills_missing) };
    return { ok: { handoff, documentId: review.document_id, consents } };
  } catch (error) {
    if (signal?.aborted) return { aborted: true };
    if (error instanceof ResumeUnavailable) return { unavailable: true };
    throw error;
  }
}

module.exports = { checkHandoff };
