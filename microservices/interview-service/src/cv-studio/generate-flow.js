// POST /documents/:id/generate (phase 13). Order: flag -> size -> body -> document + consent + revision -> item -> quota -> AI ->
// shape -> consent again -> answer. Nothing is stored; user_facts and the result are never logged and AI error text is never relayed.
const { callAi, refundIfBusy, isResumeBusy } = require("./ai-json-client");
const { loadDocument } = require("./resume-client");
const { failure, success } = require("./failure");
const { dailyLimit } = require("./usage-store");
const { parseGenerateInput } = require("./generate-input");
const { itemExists } = require("./review-scope");

const MAX_BODY_BYTES = 16384;
const STATUSES = new Set(["ready", "not_supported", "rejected", "unavailable", "over_limit"]);
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const timeoutMs = () => Number(process.env.CV_STUDIO_GENERATE_TIMEOUT_MS || 15000);

const disabled = () => failure(404, "cv_studio_generate_disabled", "Text generation is not available");
const badResponse = () => failure(502, "ai_bad_response", "ai-service returned an unexpected answer");

/** Maps an AI failure without ever passing its message or details through. null = the browser left. */
function generateFailure(result) {
  if (result.error === "aborted") return null;
  if (result.error === "timeout") return failure(504, "ai_timeout", "ai-service timed out");
  if (result.error === "unreachable") return failure(502, "ai_unreachable", "ai-service unreachable");
  if (result.error === "too_large") return failure(502, "upstream_response_too_large", "ai-service answer is too large");
  const { status } = result;
  if (status === 404) return disabled();
  if (status === 422) return failure(422, "invalid_request", "The text could not be generated for this request");
  if (isResumeBusy(result)) return failure(503, "resume_busy", "ai-service is busy; try again");
  if (status === 503) return failure(503, "ai_unavailable", "ai-service is unavailable");
  if (status === 401 || status === 403) return failure(502, "upstream_misconfigured", "ai-service rejected the gateway credentials");
  if (status >= 200 && status < 300) return result.json ? undefined : badResponse();
  return failure(502, "ai_error", "ai-service returned an unexpected answer");
}

function validShape(json) {
  if (!isObject(json) || !STATUSES.has(json.suggestion_status) || typeof json.message !== "string" || !isObject(json.metadata)) return false;
  if (!Array.isArray(json.sources)) return false;
  const ready = json.suggestion_status === "ready";
  return ready === isObject(json.variant) && ready === (json.sources.length > 0) && (ready || json.variant === null);
}

/** Resolves { status, body }, or null when the browser left during the AI call. */
async function generateText({ usage, pool, userId, documentId, body, contentLength, signal, ctx, consentFailure }) {
  if (process.env.CV_STUDIO_GENERATE_ENABLED !== "true") return disabled();
  const tooLarge = failure(413, "request_too_large", "The request is too large");
  if (contentLength > MAX_BODY_BYTES || Buffer.byteLength(JSON.stringify(body ?? null)) > MAX_BODY_BYTES) return tooLarge;
  if (!documentId) return failure(404, "document_not_found", "Document not found");
  const parsed = parseGenerateInput(body);
  if (parsed.error) return failure(400, "invalid_request", parsed.error);
  const { input } = parsed;
  const loaded = await loadDocument(userId, documentId, input.revision, ctx);
  if (loaded.failure) return loaded.failure;
  if (input.task === "bullet" && !itemExists(loaded.document.content, input.target.section, input.target.item_id)) {
    return failure(422, "item_not_found", "The item does not exist in this document");
  }
  if (!(await usage.take(pool, userId, dailyLimit()))) return failure(429, "cv_studio_quota_exceeded", "Daily CV Studio limit reached");

  const result = await callAi("/api/resume/generate", {
    body: { resume: loaded.document.content, task: input.task, target: input.target, user_facts: input.userFacts, ui_language: input.uiLanguage },
    signal, requestId: ctx.requestId, timeoutMs: timeoutMs(),
  });
  await refundIfBusy(usage, pool, userId, result, ctx.log, { unprocessable: true });
  const failed = generateFailure(result);
  if (failed !== undefined) return failed;
  if (!validShape(result.json)) return badResponse();
  const revoked = await consentFailure(userId, ctx);
  if (revoked) return revoked;
  const { variant, sources, suggestion_status: status, reason_code: reason, message, metadata } = result.json;
  return success({ document_revision: input.revision, variant, sources, suggestion_status: status, reason_code: reason ?? null, message, metadata });
}

module.exports = { generateText };
