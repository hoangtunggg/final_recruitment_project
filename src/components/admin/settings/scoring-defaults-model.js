// Rules of the "scoring.defaults" setting (spec 021 FR-014) for the admin screen: the same checks as the server (shared/src/settings-validate.js),
// run before anything is sent so the admin sees the problem at the field. The server stays the authority and answers 400 for anything missed.
// The draft ("raw") keeps every number as the text typed in the input, so a half-typed value can be shown and judged.

export const GROUP_TOTAL = 100;

// Layout and limits of the form. `integer`: whole numbers only. A field without `max` has none (the group total bounds it).
export const SCORING_GROUPS = [
  { id: "importance_weight", integer: true, step: 1, fields: [{ id: "required", min: 1, max: 5 }, { id: "nice_to_have", min: 1, max: 5 }] },
  { id: "factor", integer: false, step: 0.05, fields: [{ id: "strong", min: 0, max: 1 }, { id: "weak", min: 0, max: 1 }, { id: "missing", min: 0, max: 1 }] },
  { id: "group_weight", integer: true, step: 1, fields: [{ id: "skills", min: 0 }, { id: "experience", min: 0 }, { id: "education", min: 0 }, { id: "other", min: 0 }] },
];

/** Server value -> draft (numbers as text). */
export const scoringToRaw = (value) =>
  Object.fromEntries(
    SCORING_GROUPS.map((group) => [group.id, Object.fromEntries(group.fields.map((field) => [field.id, String(value?.[group.id]?.[field.id] ?? "")]))])
  );

/** Text typed in an input -> number; blank or not a number = NaN. */
export const toNumber = (text) => (typeof text === "string" && text.trim() !== "" ? Number(text) : NaN);

/** Draft -> the value the API takes (a blank field becomes NaN, which scoringErrors reports first). */
export const rawToScoring = (raw) =>
  Object.fromEntries(
    SCORING_GROUPS.map((group) => [group.id, Object.fromEntries(group.fields.map((field) => [field.id, toNumber(raw?.[group.id]?.[field.id])]))])
  );

/** Draft with one field replaced. */
export const withField = (raw, group, field, text) => ({ ...raw, [group]: { ...raw[group], [field]: text } });

const fieldReason = (number, integer, { min, max }) => {
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number))) return "type";
  if (min !== undefined && number < min) return "below_min";
  if (max !== undefined && number > max) return "above_max";
  return null;
};

/** Sum of the group weights; a blank or invalid field counts as 0 (it is flagged on its own). */
export const groupTotal = (raw) =>
  SCORING_GROUPS.find((group) => group.id === "group_weight").fields.reduce((sum, field) => {
    const number = toNumber(raw?.group_weight?.[field.id]);
    return sum + (Number.isFinite(number) ? number : 0);
  }, 0);

/**
 * Every problem of a draft, as { path: reason } with the paths and reasons of the server (400 details):
 *   "factor.strong": "below_min" | "above_max" | "type"      a field
 *   "importance_weight" | "factor": "order"                  required < nice_to_have, strong < weak < missing broken
 *   "group_weight": "sum_not_100"
 * The cross-field checks wait until every field of their group is a valid number. {} = can be sent.
 */
export function scoringErrors(raw) {
  const errors = {};
  const value = rawToScoring(raw);
  for (const group of SCORING_GROUPS) {
    for (const field of group.fields) {
      const reason = fieldReason(value[group.id][field.id], group.integer, field);
      if (reason) errors[`${group.id}.${field.id}`] = reason;
    }
  }
  const groupIsValid = (id) => !Object.keys(errors).some((path) => path.startsWith(`${id}.`));
  const { importance_weight: importance, factor } = value;
  if (groupIsValid("importance_weight") && importance.required < importance.nice_to_have) errors.importance_weight = "order";
  if (groupIsValid("factor") && (factor.strong < factor.weak || factor.weak < factor.missing)) errors.factor = "order";
  if (groupIsValid("group_weight") && groupTotal(raw) !== GROUP_TOTAL) errors.group_weight = "sum_not_100";
  return errors;
}
