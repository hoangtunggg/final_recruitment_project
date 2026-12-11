// POST /documents/:id/review. The AI payload is always built here from the document resume-service holds; nothing from
// the browser body except `revision`, `ui_language` and the JD choice (`job_id` XOR `jd_structured`, see jd-selection.js) is used.
// Order: document + consent -> revision -> JD (the job is fetched every time) -> saved review (free) -> quota -> AI -> version
// check -> save -> answer. The review is returned only after resume-service saved
// it (which re-checks consent and revision under a lock), or after a re-check when saving failed for another reason.
const { callAi, aiFailure, refundIfBusy, getReviewVersion, resetCapabilitiesCache } = require("./ai-json-client");
const { loadDocument, findReview, saveReview, ResumeUnavailable } = require("./resume-client");
const { failure, success, consentUnavailable } = require("./failure");
const { dailyLimit } = require("./usage-store");
const { parseJdInput, resolveJd } = require("./jd-selection");

const UI_LANGUAGES = new Set(["vi", "en"]);

function parseInput(body) {
  const revision = body?.revision;
  if (!Number.isInteger(revision) || revision < 1) return { error: "revision must be a positive integer" };
  if (!UI_LANGUAGES.has(body?.ui_language)) return { error: "ui_language must be vi or en" };
  const jd = parseJdInput(body);
  if (jd.failure) return { failure: jd.failure };
  return { revision, uiLanguage: body.ui_language, jd };
}

// The lookup failing only costs the cache: the AI call below still goes through the same consent-checked save.
async function cachedReview(key, ctx) {
  try {
    const found = await findReview(key, ctx);
    return found && !found.degraded ? found : null; // a degraded one may be replaced by a better review
  } catch (error) {
    if (!(error instanceof ResumeUnavailable)) throw error;
    return null;
  }
}

// PUT answered 403 / 409 / 404: relay it, the review must not be shown.
function relaySaveError(saved) {
  const code = typeof saved.json?.code === "string" ? saved.json.code : "review_not_saved";
  return failure(saved.status, code, typeof saved.json?.error === "string" ? saved.json.error : "Review was not saved", saved.json?.details);
}

/** Resolves { status, body }, or null when the browser left during the AI call (nothing to answer). */
async function reviewDocument({ usage, pool, store, jobs, userId, documentId, body, signal, log, requestId }) {
  const ctx = { requestId, log };
  const input = parseInput(body);
  if (input.failure) return input.failure;
  if (input.error) return failure(400, "invalid_request", input.error);
  const loaded = await loadDocument(userId, documentId, input.revision, ctx);
  if (loaded.failure) return loaded.failure;
  const { document } = loaded;

  const caps = await getReviewVersion(signal, requestId);
  if (caps.aborted) return null;
  if (caps.failure) return caps.failure;
  const reviewVersion = caps.version;

  const picked = await resolveJd({ store, jobs, pool, input: input.jd, ctx, signal });
  if (picked.aborted) return null;
  if (picked.failure) return picked.failure;
  const { jd, jdHash, jobId } = picked;
  const jdAnswer = { jd_hash: jdHash, job_id: jobId };

  const key = {
    user_id: userId, document_id: documentId, document_revision: input.revision, jd_hash: jdHash,
    review_version: reviewVersion, ui_language: input.uiLanguage,
  };
  const cached = await cachedReview(key, ctx);
  if (cached) return success({ review_id: cached.review_id, document_revision: cached.document_revision, review: cached.result, ...jdAnswer });

  if (!(await usage.take(pool, userId, dailyLimit()))) {
    return failure(429, "cv_studio_quota_exceeded", "Daily CV Studio limit reached");
  }
  const result = await callAi("/api/resume/review", {
    body: { resume: document.content, extraction_info: document.extraction_info, ui_language: input.uiLanguage, ...(jd ? { jd_structured: jd } : {}) }, signal, requestId,
  });
  await refundIfBusy(usage, pool, userId, result, log, { unprocessable: true });
  const review = result.json;
  const failed = aiFailure(result);
  if (failed || result.error === "aborted") return failed; // aborted -> null: the browser is gone
  if (review.review_version !== reviewVersion) {
    resetCapabilitiesCache(); // ai-service moved to another version: the next attempt asks for the current one
    return failure(503, "contract_version_mismatch", "ai-service review version changed; try again");
  }

  let saved = null;
  try {
    saved = await saveReview({
      user_id: userId, document_id: documentId, document_revision: input.revision, jd_hash: jdHash, job_id: jobId,
      review_version: reviewVersion, ui_language: input.uiLanguage, degraded: review.flags?.degraded === true, result: review,
    }, ctx);
  } catch (error) {
    if (!(error instanceof ResumeUnavailable)) throw error;
  }
  if (saved?.status === 200 && saved.json?.data?.review_id) {
    const data = saved.json.data;
    // Nothing was written (a better review for this key exists): show the stored one under its id.
    const shown = data.replaced === false && data.result ? data.result : review;
    return success({ review_id: data.review_id, document_revision: input.revision, review: shown, ...jdAnswer });
  }
  if (saved && [403, 404, 409].includes(saved.status)) return relaySaveError(saved);

  // Saving failed for another reason: show the review only if consent and revision are verifiably still fine.
  const recheck = await loadDocument(userId, documentId, input.revision, ctx);
  if (recheck.failure) return recheck.failure.status === 503 ? consentUnavailable() : recheck.failure;
  return success({ review_id: null, document_revision: input.revision, review, ...jdAnswer });
}

module.exports = { reviewDocument };
