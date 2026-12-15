// Checks a value against its registry entry (spec 021 T004). Pure: no I/O, so user-service (before it saves) and the
// runtime reader (before it trusts what user-service sent) apply the same rules.
// A failure is { key, reason } with reason one of below_min | above_max | type | sum_not_100 | order | unknown_key |
// not_allowed. `scoring.defaults` failures also carry `path` ("factor.strong") so the screen can mark the field.
const { getDefinition } = require("./settings-registry");

const WEIGHT_SHAPE = {
  importance_weight: ["required", "nice_to_have"],
  factor: ["strong", "weak", "missing"],
  group_weight: ["skills", "experience", "education", "other"],
};
const IMPORTANCE_RANGE = { min: 1, max: 5 };
const FACTOR_RANGE = { min: 0, max: 1 };
const GROUP_SUM = 100;

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const sameKeys = (object, keys) => Object.keys(object).length === keys.length && keys.every((key) => Object.hasOwn(object, key));

// Reason a number is outside [min, max] (either bound may be omitted), or null.
function rangeReason(value, { min = -Infinity, max = Infinity }) {
  if (value < min) return "below_min";
  if (value > max) return "above_max";
  return null;
}

// Reason for a single field of `scoring.defaults`: `integer` demands whole numbers, `range` is inclusive.
function fieldReason(value, { integer, ...range }) {
  if (typeof value !== "number" || !Number.isFinite(value) || (integer && !Number.isInteger(value))) return "type";
  return rangeReason(value, range);
}

function checkWeights(value) {
  if (!isPlainObject(value) || !sameKeys(value, Object.keys(WEIGHT_SHAPE))) return { reason: "type" };
  const fieldRules = {
    importance_weight: { integer: true, ...IMPORTANCE_RANGE },
    factor: { integer: false, ...FACTOR_RANGE },
    group_weight: { integer: true, min: 0 },
  };
  for (const [group, fields] of Object.entries(WEIGHT_SHAPE)) {
    if (!isPlainObject(value[group]) || !sameKeys(value[group], fields)) return { reason: "type", path: group };
    for (const field of fields) {
      const reason = fieldReason(value[group][field], fieldRules[group]);
      if (reason) return { reason, path: `${group}.${field}` };
    }
  }
  const { importance_weight: importance, factor, group_weight: groups } = value;
  if (importance.required < importance.nice_to_have) return { reason: "order", path: "importance_weight" };
  if (factor.strong < factor.weak || factor.weak < factor.missing) return { reason: "order", path: "factor" };
  const total = Object.values(groups).reduce((sum, weight) => sum + weight, 0);
  if (total !== GROUP_SUM) return { reason: "sum_not_100", path: "group_weight" };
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
    case "weights": return checkWeights(value);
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
