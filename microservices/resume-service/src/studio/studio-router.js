// CV Studio routes: public (/studio, jobseeker|admin, own data only) and internal (/internal/studio, service token).
const express = require("express");
const { roles, internalAuth, asyncHandler, isUuid } = require("@jobportal/service-kit");
const { ApiError, fail } = require("./api-error");
const consents = require("./consent-store");
const documents = require("./document-store");
const reviews = require("./review-store");
const { requireSafeText } = require("./text-safety");
const { validateDocumentInput, validateUpdateInput } = require("./document-validation");

const MAX_REVIEW_BYTES = 512 * 1024;
const HASH = /^(?:[0-9a-f]{64})?$/;
const LANGUAGES = ["vi", "en"];
const noStore = (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); };
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const bad = (message) => fail(400, "invalid_request", message);
const requireFlag = () => { if (!consents.studioEnabled()) fail(404, "cv_studio_disabled", "CV Studio is disabled"); };
const requireDocId = (id) => { if (!isUuid(id)) fail(404, "document_not_found", "Document not found"); };

function publicRouter(pool) {
  const r = express.Router();
  r.use(roles("jobseeker", "admin"), noStore);

  // Unknown purpose or a purpose without a notice version is unavailable.
  const purposeOf = (req) => {
    const { purpose } = req.params;
    if (!consents.PURPOSES.includes(purpose)) fail(404, "consent_purpose_unavailable", "Consent purpose is unavailable");
    return purpose;
  };
  const availableOf = (req) => {
    const purpose = purposeOf(req);
    if (!consents.noticeVersion(purpose)) fail(404, "consent_purpose_unavailable", "Consent purpose is unavailable");
    return purpose;
  };

  r.get("/consents/:purpose", asyncHandler(async (req, res) => ok(res, await consents.consentState(pool, req.user.id, availableOf(req)))));
  r.put("/consents/:purpose", asyncHandler(async (req, res) => {
    const purpose = availableOf(req);
    requireFlag();
    const version = req.body?.notice_version;
    if (typeof version !== "string" || !version) bad("notice_version is required");
    if (version !== consents.noticeVersion(purpose)) fail(409, "notice_version_outdated", "The notice has a newer version");
    ok(res, await consents.grantConsent(pool, req.user.id, purpose));
  }));
  // Revoking always works: flag off and an empty notice version do not block it.
  r.delete("/consents/:purpose", asyncHandler(async (req, res) => {
    const purpose = purposeOf(req);
    await consents.revokeConsent(pool, req.user.id, purpose);
    ok(res, await consents.consentState(pool, req.user.id, purpose));
  }));

  r.get("/documents", asyncHandler(async (req, res) => ok(res, await documents.listDocuments(pool, req.user.id))));
  r.post("/documents", asyncHandler(async (req, res) => {
    requireFlag();
    const input = validateDocumentInput(req.body);
    if (input.source_resume_id !== null && !isUuid(input.source_resume_id)) bad("source_resume_id must be a uuid");
    ok(res, await documents.createDocument(pool, req.user.id, input), 201);
  }));
  r.delete("/documents", asyncHandler(async (req, res) => {
    ok(res, { deleted: await documents.deleteInTransaction(pool, { userId: req.user.id }) });
  }));
  r.get("/documents/:id", asyncHandler(async (req, res) => {
    requireDocId(req.params.id);
    const doc = await documents.getDocument(pool, req.user.id, req.params.id);
    if (!doc) fail(404, "document_not_found", "Document not found");
    ok(res, doc);
  }));
  r.put("/documents/:id", asyncHandler(async (req, res) => {
    requireDocId(req.params.id);
    requireFlag();
    ok(res, await documents.updateDocument(pool, req.user.id, req.params.id, validateUpdateInput(req.body)));
  }));
  r.delete("/documents/:id", asyncHandler(async (req, res) => {
    requireDocId(req.params.id);
    const deleted = await documents.deleteInTransaction(pool, { userId: req.user.id, id: req.params.id });
    if (!deleted) fail(404, "document_not_found", "Document not found");
    ok(res, { deleted });
  }));

  r.get("/documents/:id/reviews/latest", asyncHandler(async (req, res) => {
    requireDocId(req.params.id);
    const jdHash = req.query.jd_hash ?? "";
    const language = req.query.ui_language || null;
    if (typeof jdHash !== "string" || !HASH.test(jdHash) || (language && !LANGUAGES.includes(language))) bad("invalid jd_hash or ui_language");
    const found = await reviews.latestReview(pool, { userId: req.user.id, documentId: req.params.id, jdHash, uiLanguage: language });
    if (!found.documentFound) fail(404, "document_not_found", "Document not found");
    if (!found.review) fail(404, "review_not_found", "No review yet");
    const { review } = found;
    ok(res, {
      review_id: review.id, document_revision: review.document_revision, document_stale: review.document_revision !== found.currentRevision,
      // A JD review is never reported as current here: only interview-service can check the JD (phase 08).
      jd_status: review.jd_hash === "" ? null : "unknown",
      degraded: review.degraded, review_version: review.review_version, ui_language: review.ui_language, created_at: review.created_at, result: review.result,
    });
  }));
  return r;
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
  requireSafeText([b.review_version, b.result]);
  return { ...b, job_id: b.job_id ?? null };
}

function internalRouter(pool) {
  const r = express.Router();
  r.use(internalAuth, noStore);

  r.get("/consents/:userId", asyncHandler(async (req, res) => {
    if (!isUuid(req.params.userId)) bad("userId must be a uuid");
    ok(res, await consents.internalConsents(pool, req.params.userId));
  }));
  r.get("/documents/:id", asyncHandler(async (req, res) => {
    const userId = req.query.user_id;
    if (!isUuid(userId)) bad("user_id must be a uuid");
    requireDocId(req.params.id);
    const doc = await documents.getDocument(pool, userId, req.params.id);
    if (!doc) fail(404, "document_not_found", "Document not found");
    if (!(await consents.hasActiveConsent(pool, userId))) fail(403, "consent_required", "CV Studio consent is required");
    ok(res, { id: doc.id, revision: doc.revision, title: doc.title, content: doc.content, extraction_info: doc.extraction_info, source_resume_id: doc.source_resume_id });
  }));
  r.get("/reviews", asyncHandler(async (req, res) => {
    const q = req.query;
    const key = { user_id: q.user_id, document_id: q.document_id, document_revision: Number(q.document_revision), jd_hash: q.jd_hash ?? "", review_version: q.review_version, ui_language: q.ui_language };
    if (!isUuid(key.user_id) || !isUuid(key.document_id) || !Number.isInteger(key.document_revision) || typeof key.jd_hash !== "string" || !HASH.test(key.jd_hash)
      || typeof key.review_version !== "string" || !key.review_version || !LANGUAGES.includes(key.ui_language)) bad("invalid review key");
    const found = await reviews.findReviewByKey(pool, key);
    if (!found) fail(404, "review_not_found", "Review not found");
    ok(res, found);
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
  return r;
}

// Driver errors can quote CV text (pg puts it in where/detail/internalQuery), so they are never logged as objects:
// only the SQLSTATE or system error code and the constraint name are.
const UNAVAILABLE = /^(08|53|57|40)|^E(CONN|TIMEDOUT|HOSTUNREACH|PIPE)/;
function studioErrorHandler(error, req, res, _next) {
  if (error instanceof ApiError) {
    return res.status(error.status).json({ success: false, error: error.message, code: error.code, ...(error.details && { details: error.details }) });
  }
  const code = typeof error?.code === "string" ? error.code : undefined;
  req.log?.error({ dbCode: code, constraint: error?.constraint, errorName: error?.name }, "cv studio request failed");
  const unavailable = code !== undefined && UNAVAILABLE.test(code);
  return res.status(unavailable ? 503 : 500).json({
    success: false, error: unavailable ? "Service temporarily unavailable" : "Server error", code: unavailable ? "service_unavailable" : "internal_error", requestId: req.id,
  });
}

function studioRouter(pool) {
  const r = express.Router();
  r.use("/studio", publicRouter(pool));
  r.use("/internal/studio", internalRouter(pool));
  r.use(studioErrorHandler);
  return r;
}

module.exports = { studioRouter };
