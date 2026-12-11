// Review scope (phase 13): "resume" (whole CV) | { section, item_id? }. The key is the cache key resume-service stores:
// "resume" | "section:<s>" | "item:<s>:<id>" (same grammar as ai-service scope_key()).
const SECTIONS = new Set(["basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections"]);
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/** Absent or "resume" -> whole CV. Resolves { scope, key } or { error } (names the field, never a value). */
function parseScope(value) {
  if (value === undefined || value === "resume") return { scope: "resume", key: "resume" };
  if (!isObject(value) || Object.keys(value).some((k) => k !== "section" && k !== "item_id")) return { error: "scope must be \"resume\" or {section, item_id?}" };
  if (typeof value.section !== "string" || !SECTIONS.has(value.section)) return { error: "scope.section is not a CV section" };
  const itemId = value.item_id ?? null;
  if (itemId !== null && (typeof itemId !== "string" || !ID.test(itemId) || value.section === "basics")) return { error: "scope.item_id is not valid for this section" };
  return { scope: { section: value.section, item_id: itemId }, key: itemId ? `item:${value.section}:${itemId}` : `section:${value.section}` };
}

/** true when content[section] is an array with an element whose id is itemId. */
function itemExists(content, section, itemId) {
  const items = content?.[section];
  return Array.isArray(items) && items.some((item) => isObject(item) && item.id === itemId);
}

/** true when `result` is of the asked scope: a section result carries no score and no handoff, a whole-CV one has a score basis. */
function answerMatchesScope(result, section) {
  if (!isObject(result)) return false;
  const sectionShaped = result.score_basis === "not_scored" && result.fit_score === null && !result.interview_handoff;
  return section ? sectionShaped : result.score_basis !== "not_scored";
}

module.exports = { parseScope, itemExists, answerMatchesScope, ID };
