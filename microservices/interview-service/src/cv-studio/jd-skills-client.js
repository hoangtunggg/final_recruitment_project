// POST /api/jd/skills on ai-service: structured skills of one JD text. The answer is validated like a request body
// (canonicalJd) and its extractor version must be the one the caller expects; JD text is never logged here.
// Skill catalog (spec 021 US6): when the flag is on and a version is published, the request also carries `skill_catalog: { version, skills }`
// (skill-catalog-client.js) and the answer must say it used exactly that version (`catalog_version`, top level). The extractor version does
// NOT change with the catalog: it is compared to the capabilities value as before. With nothing to send the request is the old one, and a
// `catalog_version` in the answer (the version of ai-service's own file) is kept as information.
const { callAi, aiFailure, isRefundable, resetCapabilitiesCache } = require("./ai-json-client");
const { canonicalJd } = require("./jd-hash");
const { failure } = require("./failure");
const { loadCatalog } = require("./skill-catalog-client");

const VERSION_ID = /^[0-9a-f]{64}$/;

/** Resolves { ok: true, jd, degraded, catalogVersion } or { failure, refundable } or { aborted: true } (the browser left).
 * refundable = no AI work was done (resume_busy, 404, request never sent, catalog not readable; a 422 when `unprocessable`).
 * catalogVersion = the catalog version ai-service reports (sha256 hex) or null. */
async function extractJdSkills(text, { expectedVersion, signal, requestId, timeoutMs, unprocessable = false } = {}) {
  const loaded = await loadCatalog({ signal, requestId });
  if (loaded.aborted) return { aborted: true };
  if (loaded.unavailable) return { failure: failure(503, "skill_catalog_unavailable", "The skill catalog could not be loaded; try again"), refundable: true };
  const body = loaded.catalog ? { jd_text: text, skill_catalog: loaded.catalog } : { jd_text: text };
  const result = await callAi("/api/jd/skills", { body, signal, requestId, timeoutMs });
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
  const catalogVersion = typeof json.catalog_version === "string" && VERSION_ID.test(json.catalog_version) ? json.catalog_version : null;
  if (loaded.catalog && catalogVersion !== loaded.catalog.version) {
    return { failure: failure(502, "catalog_version_mismatch", "ai-service did not use the skill catalog version it was sent"), refundable: false };
  }
  return { ok: true, jd: jd.value, degraded: json.flags.degraded, catalogVersion };
}

module.exports = { extractJdSkills };
