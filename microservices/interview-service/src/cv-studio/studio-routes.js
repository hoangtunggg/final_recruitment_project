// /api/interviews/cv-studio/*: the only way to reach ai-service parse / review / rewrite / hints. Mounted by server.js inside
// the authenticated router and BEFORE the allowlist passthrough. Every AI call: flag -> consent -> quota -> AI ->
// consent again (nothing is stored here for parse / rewrite, so the answer is withheld if consent went away meanwhile).
const express = require("express");
const { asyncHandler, isUuid, runtimeSettings } = require("@jobportal/service-kit");
const { forward } = require("../upstream-proxy");
const usageStore = require("./usage-store");
const { callAi, aiFailure, refundIfBusy } = require("./ai-json-client");
const { getConsent, loadDocument, ResumeUnavailable } = require("./resume-client");
const { reviewDocument } = require("./review-flow");
const { writingHints } = require("./hints-flow");
const { latestReview } = require("./review-latest");
const { parseJdInput, resolveJd } = require("./jd-selection");
const { postJd } = require("./jd-flow");
const jdStoreModule = require("./jd-extraction-store");
const workerUsageModule = require("./jd-worker-usage");
const jobClient = require("./job-client");
const { failure, success, consentRequired, consentUnavailable, send } = require("./failure");

const PARSE_OPTIONS = { buffer: true, abortOnClose: true, maxResponseBytes: 524288, send: false };
const quotaExceeded = () => failure(429, "cv_studio_quota_exceeded", "Daily CV Studio limit reached");

// null when the user still has consent; otherwise the reply that withholds the result.
async function consentFailure(userId, ctx) {
  try {
    return (await getConsent(userId, ctx)) ? null : consentRequired();
  } catch (error) {
    if (error instanceof ResumeUnavailable) return consentUnavailable();
    throw error;
  }
}

// The browser leaving cancels the AI call (no pay for nobody); a finished response is unaffected.
function abortSignal(res) {
  const controller = new AbortController();
  res.on("close", () => controller.abort());
  return controller.signal;
}

function cvStudioRouter(pool, { usage = usageStore, jdStore = jdStoreModule, jobs = jobClient, workerUsage = workerUsageModule } = {}) {
  const r = express.Router();
  const log = (req) => req.log;
  const ctxOf = (req) => ({ requestId: req.id, log: req.log });

  r.use((_req, res, next) => {
    if (!runtimeSettings.get("cv_studio.enabled")) {
      return send(res, failure(404, "cv_studio_disabled", "CV Studio is not available"));
    }
    next();
  });

  r.get("/quota", asyncHandler(async (req, res) => {
    const limit = usageStore.dailyLimit();
    const used = await usage.usedToday(pool, req.user.id);
    res.json({ success: true, data: { limit, used, remaining: Math.max(limit - used, 0) } });
  }));

  r.post("/parse", asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const denied = await consentFailure(userId, ctxOf(req));
    if (denied) return send(res, denied);
    if (!(await usage.take(pool, userId, usageStore.dailyLimit()))) return send(res, quotaExceeded());

    // The multipart request streams straight through; the answer is held (<= 512 KiB) so consent can be re-checked.
    const held = await forward(req, res, "ai", "/api/resume/parse", {
      ...PARSE_OPTIONS, onNotSent: () => refundIfBusy(usage, pool, userId, { notSent: true }, log(req)),
    });
    if (res.headersSent || res.destroyed) return; // forward already answered (unreachable, timeout, too large)
    let json = null;
    try { json = JSON.parse(held.text); } catch { /* not JSON */ }
    const result = { status: held.status, json };
    await refundIfBusy(usage, pool, userId, result, log(req));
    const failed = aiFailure(result);
    if (failed) return send(res, failed);
    const revoked = await consentFailure(userId, ctxOf(req));
    if (revoked) return send(res, revoked);
    send(res, success(json));
  }));

  r.post("/jd", asyncHandler(async (req, res) => {
    const reply = await postJd({
      pool, usage, store: jdStore, jobs, workerUsage, userId: req.user.id, body: req.body, signal: abortSignal(res), ctx: ctxOf(req), consentFailure,
    });
    if (reply && !res.destroyed) send(res, reply);
  }));

  r.post("/documents/:id/review", asyncHandler(async (req, res) => {
    if (!isUuid(req.params.id)) return send(res, failure(404, "document_not_found", "Document not found"));
    const reply = await reviewDocument({
      usage, pool, store: jdStore, jobs, userId: req.user.id, documentId: req.params.id, body: req.body, signal: abortSignal(res), log: log(req), requestId: req.id,
    });
    if (reply && !res.destroyed) send(res, reply);
  }));

  r.post("/documents/:id/hints", asyncHandler(async (req, res) => {
    const reply = await writingHints({
      userId: req.user.id, documentId: isUuid(req.params.id) ? req.params.id : null, body: req.body, signal: abortSignal(res), ctx: ctxOf(req), consentFailure,
    });
    if (reply && !res.destroyed) {
      res.set("Cache-Control", "private, no-store");
      send(res, reply);
    }
  }));

  r.get("/documents/:id/reviews/latest", asyncHandler(async (req, res) => {
    const reply = await latestReview({
      pool, store: jdStore, jobs, userId: req.user.id, documentId: req.params.id, query: req.query, ctx: ctxOf(req), signal: abortSignal(res),
    });
    if (!res.destroyed) send(res, reply);
  }));

  r.post("/documents/:id/rewrite", asyncHandler(async (req, res) => {
    const userId = req.user.id;
    const { revision, target, ui_language: uiLanguage } = req.body || {};
    if (!isUuid(req.params.id)) return send(res, failure(404, "document_not_found", "Document not found"));
    if (!Number.isInteger(revision) || revision < 1 || !target || typeof target !== "object" || Array.isArray(target)
      || !["vi", "en"].includes(uiLanguage)) {
      return send(res, failure(400, "invalid_request", "revision, target and ui_language are required"));
    }
    const input = parseJdInput(req.body);
    if (input.failure) return send(res, input.failure);
    const signal = abortSignal(res);
    const loaded = await loadDocument(userId, req.params.id, revision, ctxOf(req));
    if (loaded.failure) return send(res, loaded.failure);
    const picked = await resolveJd({ store: jdStore, jobs, pool, input, ctx: ctxOf(req), signal });
    if (picked.aborted) return;
    if (picked.failure) return send(res, picked.failure);
    if (!(await usage.take(pool, userId, usageStore.dailyLimit()))) return send(res, quotaExceeded());

    const result = await callAi("/api/resume/rewrite", {
      body: { resume: loaded.document.content, target, jd_structured: picked.jd, ui_language: uiLanguage }, signal, requestId: req.id,
    });
    await refundIfBusy(usage, pool, userId, result, log(req), { unprocessable: true });
    const failed = aiFailure(result);
    if (failed || result.error === "aborted") return failed && !res.destroyed ? send(res, failed) : undefined;
    // A 200 without a ready suggestion that made no LLM call (input_tokens 0) cost nothing: give the turn back. An LLM answer that
    // was rejected still spends the turn, so rejected answers cannot buy unlimited LLM calls. refundIfBusy only covers non-200
    // answers, so no double refund.
    if (result.json.suggestion_status !== "ready" && result.json.metadata?.input_tokens === 0) {
      try { await usage.refund(pool, userId); } catch (error) { log(req)?.error({ err: error }, "cv studio quota refund failed"); }
    }
    const revoked = await consentFailure(userId, ctxOf(req));
    if (revoked) return send(res, revoked);
    send(res, success(result.json));
  }));

  return r;
}

module.exports = { cvStudioRouter };
