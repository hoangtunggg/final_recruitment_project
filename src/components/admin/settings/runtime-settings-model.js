// Pure helpers of the runtime settings tabs (spec 021 T020 / T022): drafts, client checks, error mapping. No React, no i18n.
// An "item" is one entry of GET /api/settings/runtime: { key, group, type, min, max, parent, value, source, version, default, env_value }.
// A draft ("raw") is what the inputs hold: a boolean for a flag, the typed text for a number, nested text for the scoring weights, the rows of the status list (status-options-model.js).
import { rawToScoring, scoringErrors, scoringToRaw } from "./scoring-defaults-model.js";
import { rawToStatusOptions, statusOptionsErrors, statusOptionsToRaw } from "./status-options-model.js";

export const SCORING_KEY = "scoring.defaults";
export const SCALAR_PATH = "value"; // the "path" of an error on a key that is a single value

// Which registry groups a tab shows (the hook keeps only these items).
export const LIMITS_TAB_GROUPS = ["flags", "limits"];
export const SCORING_TAB_GROUPS = ["scoring"];
export const CONSENT_TAB_GROUPS = ["consent"];
export const STATUS_TAB_GROUPS = ["applications"];
export const STATUS_OPTIONS_KEY = "applications.status_options";

// i18n keys are split on ".", so a registry key ("cv_studio.daily_limit") is looked up as "cv_studio_daily_limit".
export const labelKey = (key) => key.replaceAll(".", "_");

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => deepEqual(a[key], b[key]));
}

/** The draft an item starts from (its value as the server has it). */
export function toRaw(item) {
  if (item.type === "bool") return Boolean(item.value);
  if (item.type === "weights") return scoringToRaw(item.value);
  if (item.type === "status_options") return statusOptionsToRaw(item.value);
  return String(item.value ?? ""); // a number input's text, or the chosen version of an enum ("" = none yet)
}

/** Draft -> typed value (a number input left blank or half typed is NaN). */
export function fromRaw(item, raw) {
  if (item.type === "bool") return raw === true;
  if (item.type === "weights") return rawToScoring(raw);
  if (item.type === "status_options") return rawToStatusOptions(raw, item.value);
  if (item.type === "enum") return typeof raw === "string" ? raw : "";
  return typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
}

// Problems of one draft as { path: reason }: {} when it can be sent.
export function clientErrors(item, raw) {
  if (item.type === "weights") return scoringErrors(raw);
  if (item.type === "status_options") return statusOptionsErrors(raw);
  if (item.type === "bool") return {};
  if (item.type === "enum") return item.allowed?.includes(raw) ? {} : { [SCALAR_PATH]: "not_allowed" }; // "" (none yet) is only ever shown, never sent
  const value = fromRaw(item, raw);
  if (!Number.isFinite(value) || (item.type === "int" && !Number.isInteger(value))) return { [SCALAR_PATH]: "type" };
  if (item.min !== undefined && value < item.min) return { [SCALAR_PATH]: "below_min" };
  if (item.max !== undefined && value > item.max) return { [SCALAR_PATH]: "above_max" };
  return {};
}

export const isDirty = (item, raw) => !deepEqual(fromRaw(item, raw), item.value);

/** True when a changed draft breaks a rule: Save stays off, the form shows which field. An untouched item is never blocking. */
export const hasBlockingErrors = (items, rawOf) =>
  items.some((item) => isDirty(item, rawOf(item.key)) && Object.keys(clientErrors(item, rawOf(item.key))).length > 0);

/** A flag whose parent is switched off (in the draft) cannot be switched on: the services treat it as off. */
export const parentIsOff = (item, rawOf) => Boolean(item.parent) && rawOf(item.parent) !== true;

/** [{ key, value, version }] for every item whose draft differs from the saved value (the body of PUT). */
export const buildChanges = (items, rawOf) =>
  items.filter((item) => isDirty(item, rawOf(item.key))).map((item) => ({ key: item.key, value: fromRaw(item, rawOf(item.key)), version: item.version }));

/**
 * What a failed save means (axios error):
 *   { kind: "conflict" }                   409 setting_conflict: someone saved first
 *   { kind: "invalid", byKey }             400 invalid_setting: byKey = { key: { path: reason } }, "value" for a single value
 *   { kind: "other", message }             anything else; message = the server text if there is one
 */
export function describeSaveError(error) {
  const status = error?.response?.status;
  const data = error?.response?.data ?? {};
  if (status === 409 && data.code === "setting_conflict") return { kind: "conflict" };
  if (status === 400 && data.code === "invalid_setting" && Array.isArray(data.details)) {
    const byKey = {};
    for (const { key, reason, path } of data.details) byKey[key] = { ...byKey[key], [path ?? SCALAR_PATH]: reason };
    return { kind: "invalid", byKey };
  }
  return { kind: "other", message: typeof data.error === "string" ? data.error : null };
}
