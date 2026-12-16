// Pure rules of the skill catalog (spec 021 US6): matching key, canonical form, version id and the checks every edit passes.
// No I/O. The key mirrors ai-service `skill_normalizer.match_key` EXACTLY (Python: NFC, lower(), split() on any whitespace, join
// with one space): the catalog an admin edits must match skills in a JD the same way the file did. A test compares both.
//
// Content = { skills: [{ slug, name, aliases[], group, active, merged_into? }] }.
//  - A skill's TERMS are the keys of its slug, its name and its aliases. A term may belong to ONE active skill only (a JD word
//    must lead to one slug); inactive skills (retired, or merged into another) keep their terms out of the matching.
//  - A slug is an identity: unique among ALL skills, active or not, so a retired slug is never reused for another skill.
const crypto = require("node:crypto");

// Python str.split() with no argument splits on str.isspace(): U+0009-000D, U+001C-0020, U+0085, U+00A0, U+1680, U+2000-200A,
// U+2028, U+2029, U+202F, U+205F and U+3000. JS \s differs (it has U+FEFF, and lacks U+001C-001F and U+0085), hence the explicit list.
// Built from code points on purpose: some of them are line terminators and must not appear raw in the source.
const SPACE_RANGES = [[0x09, 0x0d], [0x1c, 0x20], [0x85], [0xa0], [0x1680], [0x2000, 0x200a], [0x2028, 0x2029], [0x202f], [0x205f], [0x3000]];
const WHITESPACE = new RegExp(`[${SPACE_RANGES.map(([from, to = from]) => `${String.fromCodePoint(from)}-${String.fromCodePoint(to)}`).join("")}]+`, "u");

function matchKey(term) {
  return String(term).normalize("NFC").toLowerCase().split(WHITESPACE).filter(Boolean).join(" ");
}

const GROUPS = Object.freeze(["backend", "frontend", "mobile_fullstack", "devops", "ai_data"]);
const SLUG_PATTERN = /^[a-z0-9][a-z0-9.+#-]{0,59}$/; // the pattern ai-service accepts for a slug (resume/models_jd_skills.py)
const LIMITS = Object.freeze({ name: 80, alias: 80, aliases: 100, skills: 1000 });

// Every rule failure is { code, status, ...detail }; the route puts it in the response as it is.
const problem = (code, status, detail = {}) => ({ code, status, ...detail });
const isText = (value, max) => typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;

// Keys of the skill's slug, name and aliases, each once.
const termsOf = (skill) => [...new Set([skill.slug, skill.name, ...skill.aliases].map(matchKey).filter(Boolean))];

// Aliases as saved: trimmed, empty ones dropped, one per key, none equal to the skill's own slug / name (those match anyway), sorted by key.
function cleanAliases(skill) {
  const own = new Set([matchKey(skill.slug), matchKey(skill.name)]);
  const byKey = new Map();
  for (const alias of skill.aliases) {
    const key = matchKey(alias);
    if (key && !own.has(key) && !byKey.has(key)) byKey.set(key, String(alias).trim());
  }
  return [...byKey].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, alias]) => alias);
}

// Same content -> same bytes: skills sorted by slug, fixed key order. This is what the version id hashes.
function canonicalize(content) {
  const skills = content.skills.map((skill) => ({
    slug: skill.slug, name: skill.name.trim(), aliases: cleanAliases(skill), group: skill.group, active: skill.active,
    ...(skill.merged_into ? { merged_into: skill.merged_into } : {}),
  }));
  return { skills: skills.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0)) };
}

const catalogId = (content) => crypto.createHash("sha256").update(JSON.stringify(canonicalize(content))).digest("hex");

function checkSkill(skill) {
  const bad = (code) => problem(code, 400, { slug: typeof skill?.slug === "string" ? skill.slug : null });
  if (skill === null || typeof skill !== "object" || Array.isArray(skill)) return problem("invalid_skill", 400);
  if (typeof skill.slug !== "string" || !SLUG_PATTERN.test(skill.slug)) return bad("invalid_slug");
  if (!isText(skill.name, LIMITS.name)) return bad("invalid_name");
  if (!GROUPS.includes(skill.group)) return bad("invalid_group");
  if (typeof skill.active !== "boolean") return bad("invalid_skill");
  if (!Array.isArray(skill.aliases) || !skill.aliases.every((alias) => isText(alias, LIMITS.alias))) return bad("invalid_alias");
  if (cleanAliases(skill).length > LIMITS.aliases) return bad("too_many_aliases");
  return null;
}

// First rule the content breaks, or null. `last`: slugs the admin just changed. They are checked after the others, so a term two skills
// share is reported on the changed skill with the long-standing holder as `owner` ("this alias already belongs to X"), not the other way round.
function checkContent(content, { last = [] } = {}) {
  if (content === null || typeof content !== "object" || !Array.isArray(content.skills)) return problem("invalid_content", 400);
  if (content.skills.length > LIMITS.skills) return problem("too_many_skills", 400);
  const slugs = new Set();
  const holder = new Map(); // term -> slug of the ACTIVE skill that has it
  for (const skill of content.skills) {
    const invalid = checkSkill(skill);
    if (invalid) return invalid;
    if (slugs.has(skill.slug)) return problem("duplicate_slug", 409, { slug: skill.slug });
    slugs.add(skill.slug);
  }
  for (const skill of [...content.skills.filter((s) => !last.includes(s.slug)), ...content.skills.filter((s) => last.includes(s.slug))]) {
    if (skill.merged_into && (skill.active || !slugs.has(skill.merged_into) || skill.merged_into === skill.slug)) return problem("invalid_merge", 400, { slug: skill.slug });
    if (!skill.active) continue;
    for (const term of termsOf(skill)) {
      if (holder.has(term) && holder.get(term) !== skill.slug) return problem("alias_conflict", 409, { slug: skill.slug, term, owner: holder.get(term) });
      holder.set(term, skill.slug);
    }
  }
  return null;
}

// What ai-service receives (research R8): active skills only, { version, skills: [{ slug, name, aliases }] }.
function toSnapshot(id, content) {
  return { version: id, skills: canonicalize(content).skills.filter((skill) => skill.active).map(({ slug, name, aliases }) => ({ slug, name, aliases })) };
}

module.exports = { matchKey, canonicalize, catalogId, checkContent, checkSkill, termsOf, toSnapshot, problem, GROUPS, SLUG_PATTERN, LIMITS };
