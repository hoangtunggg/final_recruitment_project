// Suggestion target table: kind (scalar/entry/entry_list/string_list/item/item_list), allowed ops, node lookup.
// Shared contract with the Python reference (suggestion_targets.py); change both together with the cases file.
export const BASICS_SCALAR = ["headline", "summary"];
export const SCALAR_FIELDS = {
  experience: ["company", "title", "start_date", "end_date"],
  projects: ["name", "role", "start_date", "end_date"],
  education: ["school", "degree", "major", "gpa", "start_date", "end_date"],
  skills: ["group"],
  certifications: ["name", "issuer", "date"],
  languages: ["name", "level"],
  awards: ["name", "issuer", "date"],
  custom_sections: ["title"],
};
export const ENTRY_LIST_FIELD = { experience: "bullets", projects: "bullets", custom_sections: "items" };
export const STRING_LIST_FIELD = { experience: "tech_stack", projects: "tech_stack", skills: "items" };
export const OPS_BY_KIND = {
  scalar: ["add", "replace", "remove"], entry: ["replace", "remove"], entry_list: ["add"],
  string_list: ["add", "remove"], item: ["remove"], item_list: ["add"],
};
export const TARGET_SECTIONS = ["basics", ...Object.keys(SCALAR_FIELDS)];

/** Kind of a target, or null for an invalid combination (e.g. basics.email, projects.url). */
export function targetKind(t) {
  const { section: s, item_id: i, bullet_id: b, field: f } = t;
  if (s === "basics") return i === null && b === null && BASICS_SCALAR.includes(f) ? "scalar" : null;
  if (i === null) return b === null && f === null ? "item_list" : null;
  if (f === null) return b === null ? "item" : null;
  if (b !== null) return f === "text" && Object.hasOwn(ENTRY_LIST_FIELD, s) ? "entry" : null;
  if (SCALAR_FIELDS[s].includes(f)) return "scalar";
  if (ENTRY_LIST_FIELD[s] === f) return "entry_list";
  if (STRING_LIST_FIELD[s] === f) return "string_list";
  return null;
}

export const getItem = (data, section, itemId) => data[section].find((x) => x.id === itemId) ?? null;
export const getEntry = (item, section, entryId) => item[ENTRY_LIST_FIELD[section]].find((x) => x.id === entryId) ?? null;
/** Object holding a scalar field (basics or an item); null when the item does not exist. */
export const scalarHolder = (data, t) => (t.section === "basics" ? data.basics : getItem(data, t.section, t.item_id));
