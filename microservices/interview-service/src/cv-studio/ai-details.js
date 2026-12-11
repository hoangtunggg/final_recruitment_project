// ai-service error `details` as the browser may see them: only the keys the CV Studio contract documents, each with a
// value from its known list. Anything else (unknown keys, other values, other types) is dropped, so a bug on the AI
// side can never carry CV text to the client. Sources: ai-service extraction/models.py ERROR_REASONS and
// docs/ai-service/06-api-contract.md (parse errors).
const REASONS = new Set([
  "unsupported", "password_protected", "legacy_doc", "macro_enabled", "unsupported_encoding", "embedded_object", // 415
  "empty", "corrupt", "too_short", "glyphs_missing", "archive_limits", "timeout", "parser_failed", "worker_output", // 422
  "ocr_failed", "ocr_timeout",
]);
const LIMITS = new Set(["bytes", "pages", "text", "lines", "pixels"]); // 413 cv_too_large

/** { reason } and/or { limit } with allowed values, or undefined when nothing passes. */
function filterAiDetails(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) return undefined;
  const out = {};
  if (typeof details.reason === "string" && REASONS.has(details.reason)) out.reason = details.reason;
  if (typeof details.limit === "string" && LIMITS.has(details.limit)) out.limit = details.limit;
  return Object.keys(out).length ? out : undefined;
}

module.exports = { filterAiDetails };
