// CV Studio routes: public (/studio, jobseeker|admin, own data only) and internal (/internal/studio, service token).
const express = require("express");
const { roles, internalAuth, asyncHandler, isUuid } = require("@jobportal/service-kit");
const { ApiError, fail } = require("./api-error");
const consents = require("./consent-store");
const documents = require("./document-store");
const reviewRoutes = require("./review-routes");
const { validateDocumentInput, validateUpdateInput } = require("./document-validation");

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

  reviewRoutes.mountPublic(r, pool);
  return r;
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
  reviewRoutes.mountInternal(r, pool);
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
