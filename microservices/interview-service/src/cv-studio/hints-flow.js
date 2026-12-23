// POST /documents/:id/hints (phase 13 writing hints). Order: flag -> {revision} -> document + consent + revision -> AI -> shape ->
// consent again -> answer. No quota, nothing stored, nothing but counts logged; AI error text is never relayed.
const { runtimeSettings } = require("@jobportal/service-kit");
const { callAi, isResumeBusy } = require("./ai-json-client");
const { loadDocument } = require("./resume-client");
const { failure, success } = require("./failure");
const { validShape } = require("./hints-shape");

const timeoutMs = () => Number(process.env.CV_STUDIO_HINTS_TIMEOUT_MS || 5000);
const disabled = () => failure(404, "cv_studio_hints_disabled", "Writing hints are not available");
const badResponse = () => failure(502, "ai_bad_response", "ai-service returned an unexpected answer");

/** Maps an AI failure without ever passing its message or details through. null = the browser left; undefined = usable answer. */
function hintsFailure(result) {
  if (result.error === "aborted") return null;
  if (result.error === "timeout") return failure(504, "ai_timeout", "ai-service timed out");
  if (result.error === "unreachable") return failure(502, "ai_unreachable", "ai-service unreachable");
  if (result.error === "too_large") return failure(502, "upstream_response_too_large", "ai-service answer is too large");
  const { status } = result;
  if (status === 404) return disabled();
  if (status === 422) return failure(422, "invalid_request", "Hints could not be produced for this request");
  if (isResumeBusy(result)) return failure(503, "resume_busy", "ai-service is busy; try again");
  if (status === 503) return failure(503, "ai_unavailable", "ai-service is unavailable");
  if (status === 401 || status === 403) return failure(502, "upstream_misconfigured", "ai-service rejected the gateway credentials");
  if (status >= 200 && status < 300) return result.json ? undefined : badResponse();
  return failure(502, "ai_error", "ai-service returned an unexpected answer");
}

const validBody = (body) => body !== null && typeof body === "object" && !Array.isArray(body)
  && Object.keys(body).length === 1 && Number.isInteger(body.revision) && body.revision >= 1;

/** Resolves { status, body }, or null when the browser left during the AI call. */
async function writingHints({ userId, documentId, body, signal, ctx, consentFailure }) {
  if (!runtimeSettings.get("cv_studio.hints.enabled")) return disabled();
  if (!documentId) return failure(404, "document_not_found", "Document not found");
  if (!validBody(body)) return failure(400, "invalid_request", "body must be exactly { revision }");
  const loaded = await loadDocument(userId, documentId, body.revision, ctx);
  if (loaded.failure) return loaded.failure;

  const result = await callAi("/api/resume/hints", { body: { resume: loaded.document.content }, signal, requestId: ctx.requestId, timeoutMs: timeoutMs() });
  const failed = hintsFailure(result);
  if (failed !== undefined) return failed;
  if (!validShape(result.json)) return badResponse();
  const revoked = await consentFailure(userId, ctx);
  if (revoked) return revoked;
  const { hints_version: version, hints } = result.json;
  ctx.log?.info({ hints: hints.length }, "cv studio hints");
  return success({ document_revision: body.revision, hints_version: version, hints });
}

module.exports = { writingHints };
