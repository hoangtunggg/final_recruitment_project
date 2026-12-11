// Tells the user WHICH field is invalid. `path` comes from validateResume (e.g. "experience[1].start_date"); it has no
// CV content. The UI turns {section, item, field} into a sentence with the editor's own labels.
export const TITLE_MAX = 200;

/** @returns {{section: string|null, item: number|null, field: string}|null} item is 1-based */
export function invalidFieldRef(path) {
  if (typeof path !== "string" || path === "") return null;
  const parts = path.match(/[^.[\]]+/g) ?? [];
  if (parts.length === 0) return null;
  const section = parts.length > 1 ? parts[0] : null;
  const rest = section ? parts.slice(1) : parts;
  let item = null;
  let fields = rest;
  if (section && section !== "basics" && /^\d+$/.test(rest[0] ?? "")) {
    item = Number(rest[0]) + 1;
    fields = rest.slice(1);
  }
  // numeric indexes and a trailing `text` belong to the list field they sit in (bullets, items)
  const named = fields.filter((p) => !/^\d+$/.test(p));
  const field = named[0] ?? parts[parts.length - 1];
  return { section, item, field };
}

/** The document title is required (the backend answers 400 otherwise). */
export const isTitleValid = (title) => typeof title === "string" && title.trim() !== "" && [...title].length <= TITLE_MAX;
