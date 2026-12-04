/**
 * Pure text matching for the home job browser (no React, no i18n), so it can be unit tested with `node --test`.
 *
 * - Accent-insensitive: "ha noi" finds "Hà Nội", "dang" finds "Đăng" (đ -> d, combining marks removed).
 * - Every query word must match (AND), in any order: "react senior" finds "Senior React Developer".
 * - Words match on word boundaries: "java" does not match "javascript", "go" does not match "google".
 *   Tokens with symbols ("c#", ".net", "node.js", "ci/cd") match as plain substrings.
 * - Locations: city aliases ("HCM", "TP.HCM", "Sài Gòn", "Hồ Chí Minh") all mean the same city.
 * - Relevance: a word found in the title counts most, then skills, company, level / job type, the long text last.
 */

/** Lowercase, strip Vietnamese diacritics, collapse whitespace. */
export const fold = (value) =>
  String(value ?? "")
    .replace(/[đĐ]/g, "d")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** True when `term` (already folded) appears in `text` (already folded) as a whole word or phrase. */
export const containsTerm = (text, term) => {
  if (!term) return true;
  if (/[^a-z0-9 ]/.test(term)) return text.includes(term); // c#, .net, node.js, ci/cd: no word boundary to rely on
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(term)}([^a-z0-9]|$)`).test(text);
};

/** Query -> folded words; short filler words that carry no meaning in a job search are dropped. */
const STOP_WORDS = new Set(["va", "and", "the", "cho", "o", "tai", "in", "at", "job", "jobs", "viec", "lam"]);
export const queryTokens = (query) =>
  fold(query)
    .split(" ")
    .map((token) => token.replace(/^[^a-z0-9.#+]+|[^a-z0-9#+]+$/g, ""))
    .filter((token) => token && !STOP_WORDS.has(token));

/** Canonical city -> spellings people type (folded). A location filter equal to any spelling matches the city. */
export const CITY_ALIASES = {
  "ho chi minh": ["ho chi minh", "hcm", "tp hcm", "tp.hcm", "tphcm", "tp. hcm", "sai gon", "saigon", "hochiminh", "thanh pho ho chi minh"],
  "ha noi": ["ha noi", "hanoi", "hn", "tp ha noi", "thu do"],
  "da nang": ["da nang", "danang", "dn"],
  "bac ninh": ["bac ninh"],
  "hai phong": ["hai phong", "haiphong"],
  "can tho": ["can tho", "cantho"],
  remote: ["remote", "tu xa", "lam tu xa", "online", "wfh"],
};

/** Folded location text -> canonical city key, or null when it is not a known city. */
export const canonicalCity = (value) => {
  const text = fold(value).replace(/\s*\.\s*/g, ".");
  if (!text) return null;
  for (const [city, spellings] of Object.entries(CITY_ALIASES)) {
    if (spellings.some((spelling) => text === spelling.replace(/\s*\.\s*/g, "."))) return city;
  }
  for (const [city, spellings] of Object.entries(CITY_ALIASES)) {
    if (spellings.some((spelling) => spelling.length > 3 && containsTerm(text, spelling))) return city;
  }
  return null;
};

/** Does the job's location satisfy the location filter? Known cities compare by city, anything else by folded text. */
export const matchesLocation = (jobLocation, filterLocation) => {
  if (!filterLocation) return true;
  const wanted = canonicalCity(filterLocation);
  if (wanted) return canonicalCity(jobLocation) === wanted || containsTerm(fold(jobLocation), wanted);
  return fold(jobLocation).includes(fold(filterLocation));
};

/** The folded fields of a job, built once per job and reused by search, category and relevance. */
export const jobFields = (job) => ({
  title: fold(job.title),
  skills: fold(Array.isArray(job.skills) ? job.skills.join(", ") : job.skills),
  company: fold(job.company),
  // Level, job type and city typed into the keyword box: "senior", "full-time", "react ha noi".
  meta: fold(`${job.experience || ""} ${job.type || ""} ${job.location || ""}`),
  body: fold(`${job.requirements || ""} ${job.responsibilities || ""} ${job.description || ""}`),
});

const FIELD_WEIGHTS = { title: 8, meta: 6, skills: 5, company: 4, body: 1 }; // level is a structured field: trust it over skills

/**
 * Relevance of a job for the query words: 0 when any word is missing from every field (the job does not match),
 * otherwise the sum of the best field weight of each word, plus a bonus when the whole query appears in the title.
 */
export const relevanceScore = (fields, tokens, rawQuery = "") => {
  if (!tokens.length) return 1;
  let score = 0;
  for (const token of tokens) {
    const best = Object.entries(FIELD_WEIGHTS).find(([field]) => containsTerm(fields[field], token));
    if (!best) return 0;
    score += best[1];
  }
  const phrase = fold(rawQuery);
  if (tokens.length > 1 && phrase && fields.title.includes(phrase)) score += 6;
  return score;
};

/** Does the job belong to a category, judged from its title and skills only (not the long description)? */
export const matchesKeywords = (fields, keywords) => {
  const text = `${fields.title} | ${fields.skills}`;
  return keywords.some((keyword) => containsTerm(text, fold(keyword)));
};
