// Pure helpers behind the CV Studio editor: which fields each section has, immutable edits, blank items with new ids.
// Every edit takes the resume and returns a new one; the confidence key tells the confirmation screen which label to drop.
import { newItemId } from "./new-item-id.js";

export const SECTION_ORDER = ["basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections"];
export const ID_PREFIX = {
  experience: "exp", projects: "proj", education: "edu", skills: "sk", certifications: "cert", languages: "lang", awards: "award", custom_sections: "cs",
};
/** Scalar fields per section (the order shown). `multiline` fields use a textarea. */
export const FIELDS = {
  basics: [["full_name", 120], ["headline", 200], ["email", 254], ["phone", 40], ["location", 120], ["summary", 2000, true]],
  experience: [["company", 200], ["title", 200], ["start_date", 7], ["end_date", 7]],
  projects: [["name", 200], ["role", 200], ["url", 500], ["start_date", 7], ["end_date", 7]],
  education: [["school", 200], ["degree", 200], ["major", 200], ["gpa", 40], ["start_date", 7], ["end_date", 7]],
  skills: [["group", 120]],
  certifications: [["name", 200], ["issuer", 200], ["date", 7]],
  languages: [["name", 80], ["level", 80]],
  awards: [["name", 200], ["issuer", 200], ["date", 7]],
  custom_sections: [["title", 120]],
};
/** Text-entry list inside an item (bullets / items) and string list (tech_stack / skill items). */
export const ENTRY_LIST = { experience: "bullets", projects: "bullets", custom_sections: "items" };
export const STRING_LIST = { experience: "tech_stack", projects: "tech_stack", skills: "items" };
export const LINK_TYPES = ["github", "linkedin", "portfolio", "other"];

const DATE_FIELDS = new Set(["start_date", "end_date", "date"]);
export const isDateField = (field) => DATE_FIELDS.has(field);

/** Key used by field_confidence for a value, e.g. `experience/exp_1/bullets/exp_1_b1/text`. */
export const confidenceKey = (...parts) => parts.filter((p) => p !== null && p !== undefined).join("/");

const mapItem = (resume, section, itemId, fn) => ({
  ...resume,
  [section]: resume[section].map((item) => (item.id === itemId ? fn(item) : item)),
});

/** Sets a scalar of basics (itemId null) or of an item. "" becomes null. */
export function setScalar(resume, section, itemId, field, value) {
  const next = value === "" ? null : value;
  if (section === "basics") return { ...resume, basics: { ...resume.basics, [field]: next } };
  return mapItem(resume, section, itemId, (item) => ({ ...item, [field]: next }));
}

export function addItem(resume, section) {
  const id = newItemId(ID_PREFIX[section]);
  const blank = { id };
  FIELDS[section].forEach(([field]) => { blank[field] = null; });
  if (ENTRY_LIST[section]) blank[ENTRY_LIST[section]] = [];
  if (STRING_LIST[section]) blank[STRING_LIST[section]] = [];
  return { resume: { ...resume, [section]: [...resume[section], blank] }, id };
}

export const removeItem = (resume, section, itemId) => ({ ...resume, [section]: resume[section].filter((i) => i.id !== itemId) });

export function addEntry(resume, section, itemId) {
  const id = newItemId("b");
  const field = ENTRY_LIST[section];
  return { resume: mapItem(resume, section, itemId, (item) => ({ ...item, [field]: [...item[field], { id, text: "" }] })), id };
}

export const setEntryText = (resume, section, itemId, entryId, text) =>
  mapItem(resume, section, itemId, (item) => ({
    ...item,
    [ENTRY_LIST[section]]: item[ENTRY_LIST[section]].map((e) => (e.id === entryId ? { ...e, text } : e)),
  }));

export const removeEntry = (resume, section, itemId, entryId) =>
  mapItem(resume, section, itemId, (item) => ({
    ...item,
    [ENTRY_LIST[section]]: item[ENTRY_LIST[section]].filter((e) => e.id !== entryId),
  }));

export const addString = (resume, section, itemId, text) =>
  mapItem(resume, section, itemId, (item) => ({ ...item, [STRING_LIST[section]]: [...item[STRING_LIST[section]], text] }));

export const removeString = (resume, section, itemId, index) =>
  mapItem(resume, section, itemId, (item) => ({
    ...item,
    [STRING_LIST[section]]: item[STRING_LIST[section]].filter((_, i) => i !== index),
  }));

export function addLink(resume) {
  const id = newItemId("link");
  return { resume: { ...resume, basics: { ...resume.basics, links: [...resume.basics.links, { id, type: "other", url: "" }] } }, id };
}

export const setLink = (resume, linkId, patch) => ({
  ...resume,
  basics: { ...resume.basics, links: resume.basics.links.map((l) => (l.id === linkId ? { ...l, ...patch } : l)) },
});

export const removeLink = (resume, linkId) => ({
  ...resume,
  basics: { ...resume.basics, links: resume.basics.links.filter((l) => l.id !== linkId) },
});

/** Adds an unassigned CV line as a text item of the custom section called `title` (created when missing). */
export function addLineToCustomSection(resume, text, title) {
  const entry = { id: newItemId("b"), text };
  const existing = resume.custom_sections.find((s) => s.title === title);
  if (existing) {
    return { ...resume, custom_sections: resume.custom_sections.map((s) => (s === existing ? { ...s, items: [...s.items, entry] } : s)) };
  }
  return { ...resume, custom_sections: [...resume.custom_sections, { id: newItemId("cs"), title, items: [entry] }] };
}

/** Ids of every bullet / text entry in the resume: used to offer "rewrite" only on bullets that exist in the saved copy. */
export function bulletIdsOf(resume) {
  const ids = new Set();
  ["experience", "projects"].forEach((s) => (resume?.[s] ?? []).forEach((item) => item.bullets.forEach((b) => ids.add(b.id))));
  return ids;
}
