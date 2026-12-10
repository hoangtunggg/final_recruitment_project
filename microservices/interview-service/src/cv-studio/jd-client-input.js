// A jd_structured pasted by the browser (review / rewrite). It is the sender's own input, but it must be what ai-service
// would accept: only the keys and types of the contract, its length limits, nothing unknown at any level, and not empty.
// (canonicalJd alone drops unknown keys, which is right for AI output but would let `{}` or `{evil:1}` spend a quota unit.)
const { canonicalJd } = require("./jd-hash");

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const KEYS = ["title", "seniority", "skills_required", "skills_nice_to_have", "responsibilities", "years_experience"];
const SKILL_KEYS = ["name", "slug"];
const YEARS_KEYS = ["min", "max"];

const extra = (object, allowed) => Object.keys(object).find((key) => !allowed.includes(key));

/** The path of the first unknown key, or null. Wrong types are left to canonicalJd. */
function unknownKey(input) {
  const top = extra(input, KEYS);
  if (top !== undefined) return top;
  for (const field of ["skills_required", "skills_nice_to_have"]) {
    if (!Array.isArray(input[field])) continue;
    for (const [index, item] of input[field].entries()) {
      const key = isObject(item) ? extra(item, SKILL_KEYS) : undefined;
      if (key !== undefined) return `${field}[${index}].${key}`;
    }
  }
  const years = isObject(input.years_experience) ? extra(input.years_experience, YEARS_KEYS) : undefined;
  return years === undefined ? null : `years_experience.${years}`;
}

/** { value } (canonical) or { error }. */
function clientJd(input) {
  if (!isObject(input)) return { error: "jd_structured must be an object" };
  const unknown = unknownKey(input);
  if (unknown) return { error: `${unknown} is not a known field` };
  const canonical = canonicalJd(input);
  if (canonical.error) return canonical;
  const { title, skills_required: required, skills_nice_to_have: nice, responsibilities } = canonical.value;
  if (!title && required.length + nice.length === 0 && responsibilities.length === 0) {
    return { error: "jd_structured needs a title, a skill or a responsibility" };
  }
  return canonical;
}

module.exports = { clientJd };
