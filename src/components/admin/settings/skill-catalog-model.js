// Pure helpers of the "Danh mục kỹ năng" tab (spec 021 US6): what is shown, how a draft differs from the published version, and how a
// failed call is told to the admin. The rules themselves (unique alias, slug pattern, no delete) are enforced by user-service; the form
// only avoids the obvious round trip.

// Same list as GROUPS in microservices/user-service/src/skill-catalog-content.js (a unit test compares the two).
export const SKILL_GROUPS = ["backend", "frontend", "mobile_fullstack", "devops", "ai_data"];
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9.+#-]{0,59}$/;
export const NAME_MAX = 80;

/** Text typed in an aliases box (commas or new lines) -> the distinct, trimmed, non-empty aliases. */
export const parseAliases = (text) => [...new Set(String(text).split(/[\n,]/).map((alias) => alias.trim()).filter(Boolean))];

const lower = (value) => String(value).toLowerCase();

/** Does the skill match what the admin typed in the search box (slug, name or any alias; empty = everything)? */
export const matchesQuery = (skill, query) => {
  const needle = lower(query).trim();
  return needle === "" || [skill.slug, skill.name, ...skill.aliases].some((text) => lower(text).includes(needle));
};

const sameText = (a, b) => JSON.stringify([a.name, a.group, a.aliases]) === JSON.stringify([b.name, b.group, b.aliases]);

/**
 * How each skill of the draft differs from the published version: Map slug -> "added" | "changed" | "retired" | "merged".
 * A skill that is the same is not in the map. `published` null (nothing published yet) -> everything is "added".
 */
export function diffCatalogs(published, draft) {
  const before = new Map((published?.skills ?? []).map((skill) => [skill.slug, skill]));
  const marks = new Map();
  for (const skill of draft?.skills ?? []) {
    const old = before.get(skill.slug);
    if (!old) marks.set(skill.slug, "added");
    else if (old.active && !skill.active) marks.set(skill.slug, skill.merged_into ? "merged" : "retired");
    else if (skill.active && !sameText(old, skill)) marks.set(skill.slug, "changed");
  }
  return marks;
}

/** { added, changed, retired } counts of a diff (merged counts as retired: the skill is gone from matching). */
export const countDiff = (marks) => {
  const counts = { added: 0, changed: 0, retired: 0 };
  for (const mark of marks.values()) counts[mark === "merged" ? "retired" : mark] += 1;
  return counts;
};

/** What the server said about a failed call: { code, details } (code "request_failed" when it did not answer with one). */
export const describeCatalogError = (error) => ({
  code: error?.response?.data?.code || "request_failed",
  details: error?.response?.data?.details || {},
});

/** First characters of a version id, for display. */
export const shortId = (id) => (id ? String(id).slice(0, 8) : "");
