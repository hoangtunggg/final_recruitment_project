// Shape guard for the ai-service hints answer (hints.v1). Structure only: closed keys, the 10 codes, the target of each code and
// string limits. No hint text is read for meaning, relayed from outside this shape, or logged.
const { ID } = require("./review-scope");

const MAX_HINTS = 250;
const MAX_TEXT = 300;
const MAX_VERSION = 64;
const BULLET_CODES = new Set(["bullet_first_person", "bullet_weak_verb", "bullet_no_action_verb", "bullet_no_number", "bullet_too_long"]);
const SUMMARY_CODES = new Set(["summary_missing", "summary_no_title", "summary_no_years", "summary_no_skills"]);
const ITEM_CODE = "item_no_result";
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const closed = (value, keys) => isObject(value) && Object.keys(value).length === keys.length && keys.every((k) => k in value);
const text = (value) => typeof value === "string" && value.length > 0 && [...value].length <= MAX_TEXT;
const pair = (value) => closed(value, ["vi", "en"]) && text(value.vi) && text(value.en);
const id = (value) => typeof value === "string" && ID.test(value);

function validTarget(code, t) {
  if (!closed(t, ["section", "item_id", "bullet_id", "field"])) return false;
  if (SUMMARY_CODES.has(code)) return t.section === "basics" && t.item_id === null && t.bullet_id === null && t.field === "summary";
  if (!["experience", "projects"].includes(t.section) || !id(t.item_id)) return false;
  if (code === ITEM_CODE) return t.bullet_id === null && t.field === "bullets";
  return BULLET_CODES.has(code) && id(t.bullet_id) && t.field === "text";
}

// Only the summary hints carry the bracket template.
const validHint = (hint) => closed(hint, ["code", "target", "message", "example"]) && validTarget(hint.code, hint.target) && pair(hint.message)
  && (SUMMARY_CODES.has(hint.code) ? pair(hint.example) : hint.example === null);

/** True when the answer has the hints.v1 shape. */
function validShape(json) {
  if (!closed(json, ["hints_version", "hints"])) return false;
  if (typeof json.hints_version !== "string" || json.hints_version.length === 0 || json.hints_version.length > MAX_VERSION) return false;
  return Array.isArray(json.hints) && json.hints.length <= MAX_HINTS && json.hints.every(validHint);
}

module.exports = { validShape };
