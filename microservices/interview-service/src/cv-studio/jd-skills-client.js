// POST /api/jd/skills on ai-service: structured skills of one JD text. The answer is validated like a request body
// (canonicalJd) and its extractor version must be the one the caller expects; JD text is never logged here.
const { callAi, aiFailure, isRefundable, resetCapabilitiesCache } = require("./ai-json-client");
const { canonicalJd } = require("./jd-hash");
const { failure } = require("./failure");

/** Resolves { ok: true, jd, degraded } or { failure, refundable } or { aborted: true } (the browser left).
 * refundable = no AI work was done (resume_busy, 404, request never sent; a 422 when `unprocessable`). */
async function extractJdSkills(text, { expectedVersion, signal, requestId, timeoutMs, unprocessable = false } = {}) {
  const result = await callAi("/api/jd/skills", { body: { jd_text: text }, signal, requestId, timeoutMs });
  if (result.error === "aborted") return { aborted: true };
  const refundable = isRefundable(result) || (unprocessable && result.status === 422);
  const failed = aiFailure(result);
  if (failed) return { failure: failed, refundable };
  const json = result.json;
  if (json.metadata?.jd_extractor_version !== expectedVersion) {
    resetCapabilitiesCache(); // ai-service moved to another extractor version: the next attempt asks for the current one
    return { failure: failure(503, "contract_version_mismatch", "ai-service JD extractor version changed; try again"), refundable: false };
  }
  const jd = canonicalJd(json.jd_structured);
  if (jd.error || typeof json.flags?.degraded !== "boolean") {
    return { failure: failure(502, "ai_bad_response", "ai-service returned an unexpected JD structure"), refundable: false };
  }
  return { ok: true, jd: jd.value, degraded: json.flags.degraded };
}

module.exports = { extractJdSkills };
