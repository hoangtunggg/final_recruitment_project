// A jd_structured pasted by the browser (review / rewrite). It is the sender's own input, but it must have the SHAPE of
// ai-service's JdStructured: every contract key present with the right type and limits, no unknown key at any level, and no
// text ai-service refuses (control characters, line breaks, lone surrogates). The CONTENT is not judged: an all-empty JD is
// valid and goes to ai-service (its jd_no_skills path). (canonicalJd alone fills defaults and drops unknown keys, which is
// right for AI output but would let `{}` or `{evil:1}` spend a quota unit.)
const { canonicalJd } = require("./jd-hash");
const { forbiddenText } = require("./jd-text-safety");

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const KEYS = ["title", "seniority", "skills_required", "skills_nice_to_have", "responsibilities", "years_experience"];
const SKILL_KEYS = ["name", "slug"];
const YEARS_KEYS = ["min", "max"];

const extra = (object, allowed) => Object.keys(object).find((key) => !allowed.includes(key));
const missing = (object, required) => required.find((key) => !Object.hasOwn(object, key));

/** The path of the first missing contract key, or null. Wrong types are left to canonicalJd. */
function missingKey(input) {
  const top = missing(input, KEYS);
  if (top !== undefined) return top;
  for (const field of ["skills_required", "skills_nice_to_have"]) {
    for (const [index, item] of (Array.isArray(input[field]) ? input[field] : []).entries()) {
      const key = isObject(item) ? missing(item, SKILL_KEYS) : undefined;
      if (key !== undefined) return `${field}[${index}].${key}`;
    }
  }
  const years = isObject(input.years_experience) ? missing(input.years_experience, YEARS_KEYS) : undefined;
  return years === undefined ? null : `years_experience.${years}`;
}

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
  const absent = missingKey(input);
  if (absent) return { error: `${absent} is required` };
  const canonical = canonicalJd(input);
  if (canonical.error) return canonical;
  const unsafe = forbiddenText(canonical.value);
  return unsafe ? { error: `${unsafe} contains characters that are not allowed` } : canonical;
}

module.exports = { clientJd };
