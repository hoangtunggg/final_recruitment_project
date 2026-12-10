// Canonical jd_structured (as strict as ai-service's JdStructured, which has extra=forbid) and the jd_hash formula. Pure.
// The canonical value is what is hashed, forwarded to ai-service and stored for jobs; BE must reject whatever
// ai-service would answer 422 to, so a user never pays quota for it.
const crypto = require("node:crypto");

const PASTED = "pasted";
const SENIORITY = ["intern", "fresher", "junior", "middle", "senior", "lead"];
const SLUG = /^[a-z0-9][a-z0-9.+#-]{0,59}$/;
const MAX_SKILLS = 20;
const MAX_RESPONSIBILITIES = 10;

const jobSource = (jobId) => `job:${String(jobId).toLowerCase()}`;
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value) => (typeof value === "string" ? value.normalize("NFC").trim() : null);

function boundedText(value, path, max) {
  const clean = text(value);
  if (clean === null || clean.length < 1 || [...clean].length > max) return { error: `${path} must be a text of 1..${max} characters` };
  return { value: clean };
}

function skills(list, path) {
  if (list === undefined || list === null) return { value: [] };
  if (!Array.isArray(list)) return { error: `${path} must be a list` };
  const out = [];
  for (const [index, item] of list.entries()) {
    const at = `${path}[${index}]`;
    if (!isObject(item)) return { error: `${at} must be an object` };
    const name = boundedText(item.name, `${at}.name`, 80);
    if (name.error) return name;
    const slug = item.slug === undefined || item.slug === null ? null : item.slug;
    if (slug !== null && (typeof slug !== "string" || !SLUG.test(slug))) return { error: `${at}.slug is not a valid slug` };
    out.push({ name: name.value, slug });
  }
  return { value: out };
}

function years(input) {
  if (input === undefined || input === null) return { value: { min: null, max: null } };
  if (!isObject(input)) return { error: "years_experience must be an object" };
  const out = {};
  for (const key of ["min", "max"]) {
    const v = input[key] === undefined ? null : input[key];
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 50)) return { error: `years_experience.${key} must be an integer 0..50 or null` };
    out[key] = v;
  }
  if (out.min !== null && out.max !== null && out.min > out.max) return { error: "years_experience.min must not exceed max" };
  return { value: out };
}

function canonicalJd(input) {
  if (!isObject(input)) return { error: "jd_structured must be an object" };
  let title = null;
  if (input.title !== undefined && input.title !== null) {
    const parsed = boundedText(input.title, "title", 120);
    if (parsed.error) return parsed;
    title = parsed.value;
  }
  const seniority = input.seniority === undefined ? null : input.seniority;
  if (seniority !== null && !SENIORITY.includes(seniority)) return { error: `seniority must be one of ${SENIORITY.join(", ")} or null` };
  const required = skills(input.skills_required, "skills_required");
  if (required.error) return required;
  const nice = skills(input.skills_nice_to_have, "skills_nice_to_have");
  if (nice.error) return nice;
  if (required.value.length + nice.value.length > MAX_SKILLS) return { error: `skills_required and skills_nice_to_have hold at most ${MAX_SKILLS} skills together` };
  const list = input.responsibilities === undefined || input.responsibilities === null ? [] : input.responsibilities;
  if (!Array.isArray(list) || list.length > MAX_RESPONSIBILITIES) return { error: `responsibilities must be a list of at most ${MAX_RESPONSIBILITIES}` };
  const responsibilities = [];
  for (const [index, item] of list.entries()) {
    const parsed = boundedText(item, `responsibilities[${index}]`, 300);
    if (parsed.error) return parsed;
    responsibilities.push(parsed.value);
  }
  const experience = years(input.years_experience);
  if (experience.error) return experience;
  return {
    value: {
      title, seniority, skills_required: required.value, skills_nice_to_have: nice.value, responsibilities, years_experience: experience.value,
    },
  };
}

/** A stored result (jsonb returns its keys in its own order) in canonical form; null when it is not a valid JD. */
const storedJd = (result) => { const canonical = canonicalJd(result); return canonical.error ? null : canonical.value; };

const jdHash = ({ source, extractorVersion, jd }) =>
  crypto.createHash("sha256").update(JSON.stringify([source, extractorVersion, jd]), "utf8").digest("hex");

module.exports = { PASTED, jobSource, canonicalJd, storedJd, jdHash };
