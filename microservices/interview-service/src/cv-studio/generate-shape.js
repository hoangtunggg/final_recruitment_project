// Shape guard for the ai-service generate answer (gen.v3). Structure only: no text is read for meaning and none is logged.
const STATUSES = new Set(["ready", "not_supported", "rejected", "unavailable", "over_limit"]);
const KINDS = new Set(["user_fact", "title", "skills", "dates"]);
const ORIGINS = new Set(["source", "allowlist", "placeholder", "computed"]);
const REASONS = new Set(["target_not_found", "item_full", "insufficient_facts", "contains_pii", "injection", "language_mismatch", "llm_error", "budget",
  "no_candidate", "invalid_plan", "too_many_sources", "invalid_suggestion", "apply_failed", "over_limit"]);
const PRE_LLM = new Set(["target_not_found", "item_full", "insufficient_facts", "contains_pii", "injection", "language_mismatch"]);
const UNAVAILABLE = new Set(["llm_error", "budget"]);
const PLANNERS = new Set(["llm", "rules"]);
const REF = /^[fc][0-9]{1,2}$/;
const MAX_TOKENS = 80;
const MAX_TOKEN_CHARS = 800;
const MAX_QUOTE_CHARS = 500;
const MAX_VERSION_CHARS = 128;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const validSource = (s) => isObject(s) && typeof s.ref === "string" && REF.test(s.ref) && KINDS.has(s.kind)
  && typeof s.quote === "string" && [...s.quote].length <= MAX_QUOTE_CHARS;
const validToken = (t) => isObject(t) && typeof t.text === "string" && t.text.length > 0 && [...t.text].length <= MAX_TOKEN_CHARS && ORIGINS.has(t.origin);

function variantText(task, variant) {
  if (task === "summary") return typeof variant.value === "string" ? variant.value : null;
  return isObject(variant.value) && typeof variant.value.text === "string" ? variant.value.text : null;
}

function validReady(json, task) {
  const { variant, sources, tokens } = json;
  if (!isObject(variant) || json.reason_code !== null && json.reason_code !== undefined) return false;
  if (sources.length === 0 || !sources.every(validSource)) return false;
  if (!Array.isArray(tokens) || tokens.length === 0 || tokens.length > MAX_TOKENS || !tokens.every(validToken)) return false;
  const text = variantText(task, variant);
  return text !== null && tokens.map((t) => t.text).join("") === text;
}

// Same mapping as the AI status_for: pre-LLM -> not_supported, llm_error/budget -> unavailable, over_limit -> over_limit, the rest -> rejected.
function statusFits(status, reason) {
  if (PRE_LLM.has(reason)) return status === "not_supported";
  if (UNAVAILABLE.has(reason)) return status === "unavailable";
  return status === (reason === "over_limit" ? "over_limit" : "rejected");
}

/** True when the answer has the gen.v3 shape for this task. */
function validShape(json, task) {
  if (!isObject(json) || !STATUSES.has(json.suggestion_status) || typeof json.message !== "string" || !isObject(json.metadata)) return false;
  if (typeof json.planner !== "string" || !PLANNERS.has(json.planner)) return false;
  const version = json.metadata.generation_version;
  if (version !== undefined && (typeof version !== "string" || version.length > MAX_VERSION_CHARS)) return false;
  if (!Array.isArray(json.sources)) return false;
  if (json.suggestion_status === "ready") return validReady(json, task);
  const empty = json.variant === null && json.sources.length === 0 && (json.tokens === undefined || (Array.isArray(json.tokens) && json.tokens.length === 0));
  return empty && REASONS.has(json.reason_code) && statusFits(json.suggestion_status, json.reason_code);
}

module.exports = { validShape };
