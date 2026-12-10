// Review scope keys: "resume" (whole CV) | "section:<s>" | "item:<s>:<id>". Same grammar as the AI service's scope_key().
const SECTIONS = ["basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections"];
const ITEM_SECTIONS = SECTIONS.filter((s) => s !== "basics");
const SCOPE_KEY = new RegExp(`^(resume|section:(${SECTIONS.join("|")})|item:(${ITEM_SECTIONS.join("|")}):[a-z0-9][a-z0-9_-]{0,63})$`);

// undefined -> "resume" (callers that predate scopes); anything invalid -> null.
function parseScopeKey(value) {
  if (value === undefined) return "resume";
  return typeof value === "string" && SCOPE_KEY.test(value) ? value : null;
}

module.exports = { SCOPE_KEY, parseScopeKey };
