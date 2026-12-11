// Review routes (public latest + internal GET/latest/handoff/PUT), keyed by scope. Mounted by studio-router.
const { asyncHandler, isUuid } = require("@jobportal/service-kit");
const { fail } = require("./api-error");
const consents = require("./consent-store");
const reviews = require("./review-store");
const { parseScopeKey } = require("./review-scope");
const { requireSafeText } = require("./text-safety");

const MAX_REVIEW_BYTES = 512 * 1024;
const HASH = /^(?:[0-9a-f]{64})?$/;
const LANGUAGES = ["vi", "en"];
const ok = (res, data) => res.status(200).json({ success: true, data });
const bad = (message) => fail(400, "invalid_request", message);
const requireFlag = () => { if (!consents.studioEnabled()) fail(404, "cv_studio_disabled", "CV Studio is disabled"); };
const requireDocId = (id) => { if (!isUuid(id)) fail(404, "document_not_found", "Document not found"); };

// A scope other than the whole CV never carries a JD.
function scopeOf(value, jdHash, jobId) {
  const scopeKey = parseScopeKey(value);
  if (scopeKey === null) bad("scope_key is invalid");
  if (scopeKey !== "resume" && (jdHash || jobId)) bad("a section review cannot carry a JD");
  return scopeKey;
}

function parseReviewBody(body) {
  const b = body && typeof body === "object" ? body : {};
  if (!isUuid(b.user_id) || !isUuid(b.document_id)) bad("user_id and document_id must be uuids");
  if (!Number.isInteger(b.document_revision) || b.document_revision < 1) bad("document_revision must be a positive integer");
  if (typeof b.jd_hash !== "string" || !HASH.test(b.jd_hash)) bad("jd_hash is invalid");
  if (b.job_id !== null && b.job_id !== undefined && !isUuid(b.job_id)) bad("job_id must be a uuid or null");
  if (b.job_id && !b.jd_hash) bad("job_id needs a non-empty jd_hash");
  if (typeof b.review_version !== "string" || !b.review_version || b.review_version.length > 128) bad("review_version is invalid");
  if (!LANGUAGES.includes(b.ui_language)) bad("ui_language is invalid");
  if (typeof b.degraded !== "boolean") bad("degraded must be a boolean");
  if (!b.result || typeof b.result !== "object" || Array.isArray(b.result)) bad("result must be an object");
  if (Buffer.byteLength(JSON.stringify(b.result), "utf8") > MAX_REVIEW_BYTES) fail(413, "review_too_large", "Review is too large");
  const scopeKey = scopeOf(b.scope_key, b.jd_hash, b.job_id);
  requireSafeText([b.review_version, b.result]);
  return { ...b, job_id: b.job_id ?? null, scope_key: scopeKey };
}

function mountPublic(r, pool) {
  r.get("/documents/:id/reviews/latest", asyncHandler(async (req, res) => {
    requireDocId(req.params.id);
    const jdHash = req.query.jd_hash ?? "";
    const language = req.query.ui_language || null;
    if (typeof jdHash !== "string" || !HASH.test(jdHash) || (language && !LANGUAGES.includes(language))) bad("invalid jd_hash or ui_language");
    const scopeKey = scopeOf(req.query.scope_key, jdHash, null);
    const found = await reviews.latestReview(pool, { userId: req.user.id, documentId: req.params.id, jdHash, uiLanguage: language, scopeKey });
    if (!found.documentFound) fail(404, "document_not_found", "Document not found");
    if (!found.review) fail(404, "review_not_found", "No review yet");
    const { review } = found;
    ok(res, {
      review_id: review.id, document_revision: review.document_revision, document_stale: review.document_revision !== found.currentRevision,
      // A JD review is never reported as current here: only interview-service can check the JD (phase 08).
      jd_status: review.jd_hash === "" ? null : "unknown",
      degraded: review.degraded, review_version: review.review_version, ui_language: review.ui_language, created_at: review.created_at, result: review.result,
      ...(scopeKey !== "resume" && { scope_key: scopeKey }),
    });
  }));
}

function mountInternal(r, pool) {
  r.get("/reviews", asyncHandler(async (req, res) => {
    const q = req.query;
    const key = { user_id: q.user_id, document_id: q.document_id, document_revision: Number(q.document_revision), jd_hash: q.jd_hash ?? "", review_version: q.review_version, ui_language: q.ui_language };
    if (!isUuid(key.user_id) || !isUuid(key.document_id) || !Number.isInteger(key.document_revision) || typeof key.jd_hash !== "string" || !HASH.test(key.jd_hash)
      || typeof key.review_version !== "string" || !key.review_version || !LANGUAGES.includes(key.ui_language)) bad("invalid review key");
    key.scope_key = scopeOf(q.scope_key, key.jd_hash, null);
    const found = await reviews.findReviewByKey(pool, key);
    if (!found) fail(404, "review_not_found", "Review not found");
    // Whole-CV answers keep their original shape; only a scoped answer names its scope.
    ok(res, key.scope_key === "resume" ? found : { ...found, scope_key: key.scope_key });
  }));
  r.get("/reviews/latest", asyncHandler(async (req, res) => {
    const { user_id: userId, document_id: documentId, job_id: jobId, jd_hash: jdHash, ui_language: language } = req.query;
    if (!isUuid(userId) || !isUuid(documentId) || (language !== undefined && !LANGUAGES.includes(language))) bad("invalid user_id, document_id or ui_language");
    if ((jobId === undefined) === (jdHash === undefined)) bad("send exactly one of job_id or jd_hash");
    if (jobId !== undefined ? !isUuid(jobId) : typeof jdHash !== "string" || !HASH.test(jdHash)) bad("invalid job_id or jd_hash");
    const found = await reviews.latestReviewForJd(pool, { userId, documentId, jdHash, jobId: jobId ?? null, uiLanguage: language ?? null });
    if (!found.documentFound) fail(404, "document_not_found", "Document not found");
    if (!found.review) fail(404, "review_not_found", "No review yet");
    const { review: x } = found;
    ok(res, {
      review_id: x.id, document_revision: x.document_revision, current_revision: found.currentRevision, jd_hash: x.jd_hash, job_id: x.job_id,
      review_version: x.review_version, ui_language: x.ui_language, degraded: x.degraded, created_at: x.created_at, result: x.result,
    });
  }));
  r.get("/reviews/:id/handoff", asyncHandler(async (req, res) => {
    const userId = req.query.user_id;
    if (!isUuid(userId) || !isUuid(req.params.id)) bad("invalid user_id or review id");
    const found = await reviews.findHandoffReview(pool, { userId, reviewId: req.params.id });
    if (!found) fail(404, "review_not_found", "Review not found");
    ok(res, found);
  }));
  r.put("/reviews", asyncHandler(async (req, res) => {
    const review = parseReviewBody(req.body);
    requireFlag();
    ok(res, await reviews.saveReview(pool, review));
  }));
}

module.exports = { mountPublic, mountInternal, parseReviewBody };
