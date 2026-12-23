// Rules of the "applications.status_options" setting (spec 021 US7, FR-021) for the admin screen: the same checks as the server
// (shared/src/settings-validate.js checkStatusOptions), run before anything is sent. The server stays the authority.
// The draft ("raw") is the list of rows in the order shown: [{ code, label_vi, label_en, visible }]. `order` is never edited: it is the
// row position (1..9) and is written when the draft becomes a value, so two statuses can never share a position.

export const STATUS_LABEL_MAX = 60; // same cap as the server
export const ALWAYS_VISIBLE = ["pending", "withdrawn"]; // the server refuses to hide these

/** Server value -> draft: rows sorted by `order`. */
export const statusOptionsToRaw = (value) =>
  [...(Array.isArray(value) ? value : [])]
    .sort((a, b) => a.order - b.order)
    .map(({ code, label_vi: labelVi, label_en: labelEn, visible }) => ({ code, label_vi: labelVi, label_en: labelEn, visible }));

/**
 * Draft -> the value the API takes: `order` = row position + 1. The list keeps the sequence of `current` (the saved value), so an untouched
 * draft equals the saved value exactly (the dirty check is a deep compare) whatever sequence it was saved in.
 */
export function rawToStatusOptions(raw, current) {
  const rows = Array.isArray(raw) ? raw : [];
  const byCode = new Map(rows.map((row, index) => [row.code, { code: row.code, label_vi: row.label_vi, label_en: row.label_en, order: index + 1, visible: row.visible }]));
  const sequence = Array.isArray(current) ? current.map((item) => item.code) : rows.map((row) => row.code);
  return sequence.map((code) => byCode.get(code)).filter(Boolean);
}

/** Draft with one field of one row replaced. */
export const withStatusField = (raw, code, field, value) => raw.map((row) => (row.code === code ? { ...row, [field]: value } : row));

/** Draft with the row of `code` moved one place up (delta -1) or down (+1); at either end it stays. */
export function moveStatus(raw, code, delta) {
  const from = raw.findIndex((row) => row.code === code);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= raw.length) return raw;
  const next = [...raw];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/**
 * Problems of a draft as { path: reason } with the paths of the server (400 details): "<code>.label_vi" / "<code>.label_en" with
 * "type" (empty) or "above_max" (over STATUS_LABEL_MAX), "<code>.visible" with "not_allowed" (pending / withdrawn hidden). {} = can be sent.
 */
export function statusOptionsErrors(raw) {
  const errors = {};
  for (const row of Array.isArray(raw) ? raw : []) {
    for (const field of ["label_vi", "label_en"]) {
      const text = typeof row[field] === "string" ? row[field].trim() : "";
      if (text === "") errors[`${row.code}.${field}`] = "type";
      else if (text.length > STATUS_LABEL_MAX) errors[`${row.code}.${field}`] = "above_max";
    }
    if (row.visible !== true && ALWAYS_VISIBLE.includes(row.code)) errors[`${row.code}.visible`] = "not_allowed";
  }
  return errors;
}
