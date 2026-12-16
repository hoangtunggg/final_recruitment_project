// The edits an admin can make to a draft (spec 021 FR-018): add, change name / group / aliases, merge, retire. Pure: each takes the draft
// content and returns { content } (canonical, ready to save) or { error } (see problem() in skill-catalog-content.js). There is no
// "delete a skill": a skill that is no longer wanted is retired (kept, inactive) or merged into another, so a criteria set or an old
// result that names it still resolves. Nothing here can touch a published version: the store only hands over the draft.
const { checkContent, canonicalize, problem } = require("./skill-catalog-content");

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const notFound = (slug) => problem("skill_not_found", 404, { slug });
const inactive = (slug) => problem("skill_inactive", 409, { slug });

// Builds the content from raw skills, checks every rule, and returns the canonical form. `changed` = slugs this edit touched.
function finish(skills, changed) {
  const content = { skills };
  const broken = checkContent(content, { last: changed });
  return broken ? { error: broken } : { content: canonicalize(content) };
}

const replace = (content, slug, change) => content.skills.map((skill) => (skill.slug === slug ? { ...skill, ...change } : skill));

function addSkill(content, input) {
  if (!isObject(input)) return { error: problem("invalid_request", 400) };
  const { slug, name, group, aliases = [] } = input;
  return finish([...content.skills, { slug, name, group, aliases, active: true }], [slug]);
}

const EDITABLE = ["name", "group", "aliases"];

function editSkill(content, slug, patch) {
  if (!isObject(patch) || Object.keys(patch).length === 0 || Object.keys(patch).some((key) => !EDITABLE.includes(key))) {
    return { error: problem("invalid_request", 400, { allowed: EDITABLE }) };
  }
  const skill = content.skills.find((candidate) => candidate.slug === slug);
  if (!skill) return { error: notFound(slug) };
  if (!skill.active) return { error: inactive(slug) };
  return finish(replace(content, slug, patch), [slug]);
}

// A merged into B: B takes A's slug, name and aliases as aliases, A stays as an inactive record that points at B (`merged_into`), and
// whatever was merged into A earlier now points at B too, so a pointer is never more than one step.
function mergeSkill(content, slug, into) {
  if (typeof into !== "string" || into === slug) return { error: problem("invalid_merge", 400, { slug }) };
  const from = content.skills.find((skill) => skill.slug === slug);
  const target = content.skills.find((skill) => skill.slug === into);
  if (!from) return { error: notFound(slug) };
  if (!target) return { error: notFound(into) };
  if (!from.active) return { error: inactive(slug) };
  if (!target.active) return { error: inactive(into) };
  return finish(content.skills.map((skill) => {
    if (skill.slug === into) return { ...skill, aliases: [...skill.aliases, from.slug, from.name, ...from.aliases] };
    if (skill.slug === slug) return { ...skill, active: false, aliases: [], merged_into: into };
    return skill.merged_into === slug ? { ...skill, merged_into: into } : skill;
  }), [into]);
}

function retireSkill(content, slug) {
  const skill = content.skills.find((candidate) => candidate.slug === slug);
  if (!skill) return { error: notFound(slug) };
  if (!skill.active) return { error: inactive(slug) };
  return finish(replace(content, slug, { active: false }));
}

module.exports = { addSkill, editSkill, mergeSkill, retireSkill };
