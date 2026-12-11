// applySuggestion: pure function applying one Suggestion to a Resume (13 steps; the ORDER is the contract).
// Mirror of ai-service apply_suggestion.py; both run apply-suggestion-cases.v1.json. No React/Vite imports.
// The caller validates the suggestion first (validateSuggestion); this function never mutates its arguments.
import {
  ENTRY_LIST_FIELD, STRING_LIST_FIELD, getEntry, getItem, scalarHolder, targetKind,
} from "./suggestion-targets.js";
import { deepEqual, isValidInputText, replaceTokens } from "./text-rules.js";
import { collectIds, validateResume } from "./validate-resume.js";

export const ERROR_CODES = [
  "invalid_confirmation", "confirmation_required", "unexpected_input", "missing_input", "invalid_input",
  "stale_precondition", "target_not_found", "stale_original", "ambiguous_target", "already_set",
  "duplicate_value", "duplicate_id", "stale_anchor", "invalid_result",
];

export class ApplySuggestionError extends Error {
  constructor(code) {
    super(code);
    this.name = "ApplySuggestionError";
    this.code = code;
  }
}

const fail = (code) => { throw new ApplySuggestionError(code); };

function preconditionHolds(data, target, expected) {
  const kind = targetKind(target);
  if (kind === "scalar") {
    const holder = scalarHolder(data, target);
    return holder !== null && deepEqual(holder[target.field], expected);
  }
  const item = getItem(data, target.section, target.item_id);
  if (item === null) return false;
  if (kind === "item") return deepEqual(item, expected);
  const entry = getEntry(item, target.section, target.bullet_id);
  return entry !== null && entry.text === expected;
}

/** Node holding the affected object; null = target or parent not found. */
function locate(data, t, kind) {
  if (kind === "scalar") return scalarHolder(data, t);
  if (kind === "item_list") return data;
  const item = getItem(data, t.section, t.item_id);
  if (kind === "entry" && item !== null) return getEntry(item, t.section, t.bullet_id);
  return item;
}

function insert(arr, value, position) {
  if (position.mode === "start") arr.unshift(value);
  else if (position.mode === "end") arr.push(value);
  else arr.splice(arr.findIndex((x) => x.id === position.after_id) + 1, 0, value);
}

function removeFrom(arr, pred) {
  arr.splice(arr.findIndex(pred), 1);
}

function mutate(data, node, s, kind, value) {
  const { op, target: t } = s;
  if (kind === "scalar") {
    node[t.field] = op === "remove" ? null : value;
  } else if (kind === "entry") {
    if (op === "replace") node.text = value;
    else removeFrom(getItem(data, t.section, t.item_id)[ENTRY_LIST_FIELD[t.section]], (x) => x === node);
  } else if (kind === "entry_list") {
    insert(node[ENTRY_LIST_FIELD[t.section]], value, s.position);
  } else if (kind === "string_list") {
    const arr = node[STRING_LIST_FIELD[t.section]];
    if (op === "add") arr.push(value);
    else removeFrom(arr, (x) => x === s.original_text);
  } else if (kind === "item") {
    removeFrom(data[t.section], (x) => x === node);
  } else {
    insert(data[t.section], value, s.position);
  }
}

function checkConfirmationsAndInputs(s, inputs, confirmedIds) {
  const required = new Set(s.confirmations.map((c) => c.id));
  const given = new Set(confirmedIds);
  if ([...given].some((id) => !required.has(id))) fail("invalid_confirmation");
  if ([...required].some((id) => !given.has(id))) fail("confirmation_required");
  const keys = new Set(s.placeholders.map((p) => p.key));
  const inputKeys = Object.keys(inputs);
  if (inputKeys.some((k) => !keys.has(k))) fail("unexpected_input");
  if ([...keys].some((k) => !Object.hasOwn(inputs, k))) fail("missing_input");
  if (!inputKeys.every((k) => isValidInputText(inputs[k]))) fail("invalid_input");
}

/**
 * @param {object} resume Resume JSON 1.0 (not modified)
 * @param {object} suggestion validated Suggestion
 * @param {Record<string,string>} inputs placeholder key -> user text
 * @param {Iterable<string>} confirmedIds confirmation ids the user ticked
 * @returns {object} new Resume; throws ApplySuggestionError with `.code` otherwise
 */
export function applySuggestion(resume, suggestion, inputs, confirmedIds) {
  const { op, target: t } = suggestion;
  const kind = targetKind(t);
  checkConfirmationsAndInputs(suggestion, inputs, confirmedIds); // steps 1-3
  const data = structuredClone(resume);
  for (const p of suggestion.preconditions) { // step 4
    if (!preconditionHolds(data, p.target, p.expected)) fail("stale_precondition");
  }
  const node = locate(data, t, kind); // step 5
  if (node === null) fail("target_not_found");
  if (kind === "string_list" && op === "remove") { // step 6
    const n = node[t.field].filter((x) => x === suggestion.original_text).length;
    if (n !== 1) fail(n === 0 ? "stale_original" : "ambiguous_target");
  }
  if (op === "replace" || (op === "remove" && (kind === "scalar" || kind === "entry"))) { // step 7
    const current = kind === "entry" ? node.text : node[t.field];
    if (current !== suggestion.original_text) fail("stale_original");
  }
  if (op === "add" && kind === "scalar" && node[t.field] !== null) fail("already_set"); // step 8
  const tokens = new Map(suggestion.placeholders.map((p) => [p.token, inputs[p.key]])); // step 9, one pass
  const value = replaceTokens(suggestion.value, tokens, t.field);
  if (op === "add" && kind === "string_list" && node[t.field].includes(value)) fail("duplicate_value"); // 10
  if (op === "add" && (kind === "entry_list" || kind === "item_list")) { // steps 11-12
    const newIds = collectIds(value);
    const existing = new Set(collectIds(data));
    if (newIds.length !== new Set(newIds).size || newIds.some((id) => existing.has(id))) fail("duplicate_id");
    const arr = kind === "entry_list" ? node[ENTRY_LIST_FIELD[t.section]] : data[t.section];
    if (suggestion.position.mode === "after" && !arr.some((x) => x.id === suggestion.position.after_id)) fail("stale_anchor");
  }
  mutate(data, node, suggestion, kind, value); // step 13: apply on the copy, re-validate the whole Resume
  if (validateResume(data) !== null) fail("invalid_result");
  return data;
}
