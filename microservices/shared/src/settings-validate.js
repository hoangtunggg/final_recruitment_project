// Checks a value against its registry entry (spec 021 T004). Pure: no I/O, so user-service (before it saves) and the
// runtime reader (before it trusts what user-service sent) apply the same rules.
// A failure is { key, reason } with reason one of below_min | above_max | type | order | unknown_key | not_allowed.
// The failures of `applications.status_options` also carry `path` ("interviewed.label_vi", or "3.code" while the code of item 3 is not
// known yet) so the screen can mark the field.
const { getDefinition, APPLICATION_STATUS_CODES, ALWAYS_VISIBLE_STATUSES, STATUS_LABEL_MAX } = require("./settings-registry");

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const sameKeys = (object, keys) => Object.keys(object).length === keys.length && keys.every((key) => Object.hasOwn(object, key));

// Reason a number is outside [min, max] (either bound may be omitted), or null.
function rangeReason(value, { min = -Infinity, max = Infinity }) {
  if (value < min) return "below_min";
  if (value > max) return "above_max";
  return null;
}

const STATUS_FIELDS = ["code", "label_vi", "label_en", "order", "visible"];

// `applications.status_options` (spec 021 US7): every one of the 9 codes exactly once, so a hidden status stays in the list with visible=false.
// Orders are 1..9 and each used once (a permutation: the admin screen writes them from the row position). pending / withdrawn cannot be hidden.
function checkStatusOptions(value) {
  const total = APPLICATION_STATUS_CODES.length;
  if (!Array.isArray(value) || value.length !== total) return { reason: "type" };
  const codes = new Set();
  const orders = new Set();
  for (const [index, item] of value.entries()) {
    if (!isPlainObject(item) || !sameKeys(item, STATUS_FIELDS)) return { reason: "type", path: String(index) };
    if (!APPLICATION_STATUS_CODES.includes(item.code) || codes.has(item.code)) return { reason: "not_allowed", path: `${index}.code` };
    codes.add(item.code);
    const at = (field) => `${item.code}.${field}`;
    for (const field of ["label_vi", "label_en"]) {
      if (typeof item[field] !== "string" || item[field].trim() === "") return { reason: "type", path: at(field) };
      if (item[field].trim().length > STATUS_LABEL_MAX) return { reason: "above_max", path: at(field) };
    }
    if (!Number.isInteger(item.order)) return { reason: "type", path: at("order") };
    const range = rangeReason(item.order, { min: 1, max: total });
    if (range) return { reason: range, path: at("order") };
    if (orders.has(item.order)) return { reason: "order", path: at("order") };
    orders.add(item.order);
    if (typeof item.visible !== "boolean") return { reason: "type", path: at("visible") };
    if (!item.visible && ALWAYS_VISIBLE_STATUSES.includes(item.code)) return { reason: "not_allowed", path: at("visible") };
  }
  return null;
}

// null when `value` is acceptable for `definition`, else { reason, path? }.
function checkValue(definition, value) {
  switch (definition.type) {
    case "bool": return typeof value === "boolean" ? null : { reason: "type" };
    case "int":
    case "number": {
      const numeric = typeof value === "number" && Number.isFinite(value) && (definition.type === "number" || Number.isInteger(value));
      if (!numeric) return { reason: "type" };
      const reason = rangeReason(value, definition);
      return reason ? { reason } : null;
    }
    case "enum":
      if (typeof value !== "string") return { reason: "type" };
      return (definition.allowed || []).includes(value) ? null : { reason: "not_allowed" };
    case "status_options": return checkStatusOptions(value);
    default: return { reason: "type" };
  }
}

// `changes` = [{ key, value }]. Returns every failure ([] = all good); unknown keys fail with unknown_key.
function validateSettings(changes) {
  const failures = [];
  for (const { key, value } of changes) {
    const definition = getDefinition(key);
    const failure = definition ? checkValue(definition, value) : { reason: "unknown_key" };
    if (failure) failures.push({ key, ...failure });
  }
  return failures;
}

module.exports = { validateSettings, checkValue };
