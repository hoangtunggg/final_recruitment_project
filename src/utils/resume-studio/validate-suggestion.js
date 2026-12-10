// Hand-written validator for Suggestion (mirror of ai-service models_suggestion.py + suggestion_value_rules.py).
// Returns null when valid, else {code, path}; nothing from the suggestion content is put in the result.
import { OPS_BY_KIND, TARGET_SECTIONS, targetKind } from "./suggestion-targets.js";
import { SECTION_MODEL, checkModel, checkSpec } from "./validate-resume.js";
import {
  countToken, hasForbiddenChars, isBlank, isPlainObject, isValidId, isValidText, replaceTokens,
} from "./text-rules.js";

const MAX_JSON_DEPTH = 8;
const MAX_JSON_NODES = 1000;
const TOKEN_RE = /^\[[^[\]\n]{1,40}\]$/u;
const KEY_RE = /^[a-z_]{1,32}$/;
const GROUNDING = ["verified", "reworded", "confirmed_skill", "user_input", "generated"];
const CONF_TYPES = ["skill_used", "meaning_unchanged", "remove", "facts_correct"];
const GROUNDING_NEEDS = { reworded: "meaning_unchanged", confirmed_skill: "skill_used", generated: "facts_correct" };

const fail = (code, path) => ({ code, path });

/** Plain JSON only, at most 8 levels deep and 1000 expanded nodes, no cycles. Iterative. */
export function isPlainJson(root) {
  const onPath = new Set();
  const stack = [[root, 1, false]];
  let nodes = 1;
  while (stack.length > 0) {
    const [node, depth, leaving] = stack.pop();
    if (leaving) { onPath.delete(node); continue; }
    if (node === null || ["string", "boolean", "number"].includes(typeof node)) continue;
    const isArray = Array.isArray(node);
    if (!isArray && !isPlainObject(node)) return false;
    if (depth > MAX_JSON_DEPTH || onPath.has(node)) return false;
    const children = isArray ? node : Object.values(node);
    nodes += children.length;
    if (nodes > MAX_JSON_NODES) return false;
    onPath.add(node);
    stack.push([node, depth, true]);
    children.forEach((c) => stack.push([c, depth + 1, false]));
  }
  return true;
}

const scalarSpec = (section, field) => SECTION_MODEL[section].fields[field];
const scalarOk = (t, v) => typeof v === "string" && checkSpec({ ...scalarSpec(t.section, t.field), nullable: false }, v, "") === null;
const T1000 = { kind: "text", max: 1000, allowNewline: false, nullable: false };
const T80 = { kind: "text", max: 80, allowNewline: false, nullable: false };
const modelOk = (fields, v) => checkModel(fields, v, "") === null;

function targetError(t) {
  const keys = ["section", "item_id", "bullet_id", "field"];
  if (!isPlainObject(t) || Object.keys(t).length !== 4 || !keys.every((k) => Object.hasOwn(t, k))) return "target";
  if (!TARGET_SECTIONS.includes(t.section)) return "target.section";
  if (t.item_id !== null && !isValidId(t.item_id)) return "target.item_id";
  if (t.bullet_id !== null && !isValidId(t.bullet_id)) return "target.bullet_id";
  if (t.field !== null && !(typeof t.field === "string" && [...t.field].length >= 1 && [...t.field].length <= 32)) return "target.field";
  return null;
}

function originalTextError(op, t, kind, original) {
  const needed = op === "replace" || (op === "remove" && ["scalar", "entry", "string_list"].includes(kind));
  if (!needed) return original === null ? null : "original_text";
  const ok = { scalar: () => scalarOk(t, original), entry: () => checkSpec(T1000, original, "") === null,
    string_list: () => checkSpec(T80, original, "") === null }[kind]();
  return ok ? null : "original_text";
}

function valueError(op, t, kind, original, value, placeholders) {
  if (op === "remove") return value !== null || placeholders.length > 0 ? "value" : null;
  if (value === null) return "value";
  for (const p of placeholders) if (countToken(value, p.token, t.field) !== 1) return "value";
  if (op === "replace" && value === original) return "value";
  const probe = replaceTokens(value, new Map(placeholders.map((p) => [p.token, "x"])), t.field, "2000");
  let ok;
  if (kind === "scalar") ok = scalarOk(t, probe);
  else if (kind === "entry") ok = checkSpec(T1000, probe, "") === null;
  else if (kind === "string_list") ok = checkSpec(T80, probe, "") === null;
  else if (kind === "entry_list") ok = modelOk(SECTION_MODEL.experience.fields.bullets.item.fields, probe);
  else {
    ok = modelOk(SECTION_MODEL[t.section].fields, probe);
    if (ok && t.section === "projects" && probe.url !== null) return "value";
  }
  return ok ? null : "value";
}

function preconditionError(pt, expected) {
  const kind = targetKind(pt);
  let ok;
  if (kind === "scalar") ok = expected === null || scalarOk(pt, expected);
  else if (kind === "entry") ok = checkSpec(T1000, expected, "") === null;
  else if (kind === "item") ok = modelOk(SECTION_MODEL[pt.section].fields, expected);
  else return "preconditions";
  return ok ? null : "preconditions";
}

const listOf = (v, max) => Array.isArray(v) && v.length <= max;
const jsonValueOk = (v) => v === null || typeof v === "string" || isPlainObject(v);

function structureError(s) {
  const top = ["op", "target", "original_text", "value", "position", "preconditions", "needs_user_input",
    "placeholders", "requires_confirmation", "confirmations", "grounding", "conflict_key"];
  if (!isPlainObject(s) || Object.keys(s).length !== top.length || !top.every((k) => Object.hasOwn(s, k))) return "";
  if (!["add", "replace", "remove"].includes(s.op)) return "op";
  const te = targetError(s.target);
  if (te) return te;
  if (s.original_text !== null && typeof s.original_text !== "string") return "original_text";
  if (!isPlainJson(s.value) || !jsonValueOk(s.value)) return "value";
  if (typeof s.needs_user_input !== "boolean" || typeof s.requires_confirmation !== "boolean") return "flags";
  if (!GROUNDING.includes(s.grounding)) return "grounding";
  if (!isValidText(s.conflict_key, 200)) return "conflict_key";
  if (!listOf(s.preconditions, 5) || !listOf(s.placeholders, 4) || !listOf(s.confirmations, 3)) return "lists";
  return null;
}

function positionError(pos) {
  if (pos === null) return null;
  if (!isPlainObject(pos) || Object.keys(pos).length !== 2 || !Object.hasOwn(pos, "mode") || !Object.hasOwn(pos, "after_id")) return "position";
  if (!["start", "end", "after"].includes(pos.mode)) return "position";
  if (pos.after_id !== null && !isValidId(pos.after_id)) return "position";
  return (pos.mode === "after") === (pos.after_id !== null) ? null : "position";
}

function placeholderError(p) {
  if (!isPlainObject(p) || Object.keys(p).length !== 3 || !["token", "key", "label"].every((k) => Object.hasOwn(p, k))) return true;
  if (typeof p.token !== "string" || !TOKEN_RE.test(p.token) || hasForbiddenChars(p.token) || isBlank(p.token.slice(1, -1))) return true;
  if (typeof p.key !== "string" || !KEY_RE.test(p.key)) return true;
  return !isValidText(p.label, 160);
}

function confirmationError(c) {
  if (!isPlainObject(c) || Object.keys(c).length !== 4 || !["id", "type", "statement", "skill"].every((k) => Object.hasOwn(c, k))) return true;
  if (!isValidId(c.id) || !CONF_TYPES.includes(c.type) || !isValidText(c.statement, 300)) return true;
  if (c.skill !== null && !isValidText(c.skill, 80)) return true;
  return (c.type === "skill_used") !== (c.skill !== null);
}

function preconditionShapeError(p) {
  if (!isPlainObject(p) || Object.keys(p).length !== 2 || !Object.hasOwn(p, "target") || !Object.hasOwn(p, "expected")) return "preconditions";
  if (targetError(p.target)) return "preconditions";
  if (!isPlainJson(p.expected) || !jsonValueOk(p.expected)) return "preconditions";
  return null;
}

function relationsError(s, kind) {
  const { tokens, keys } = { tokens: s.placeholders.map((p) => p.token), keys: s.placeholders.map((p) => p.key) };
  if (new Set(tokens).size !== tokens.length || new Set(keys).size !== keys.length) return "placeholders";
  if (s.needs_user_input !== (s.placeholders.length > 0)) return "needs_user_input";
  const ids = s.confirmations.map((c) => c.id);
  const types = new Set(s.confirmations.map((c) => c.type));
  if (new Set(ids).size !== ids.length) return "confirmations";
  if (s.requires_confirmation !== (ids.length > 0)) return "requires_confirmation";
  if (s.op === "remove" && !types.has("remove")) return "confirmations";
  const need = GROUNDING_NEEDS[s.grounding];
  if (need !== undefined && !types.has(need)) return "grounding";
  if (s.grounding === "user_input" && s.placeholders.length === 0) return "grounding";
  const itemPre = s.preconditions.some((p) => targetKind(p.target) === "item"
    && Object.keys(p.target).every((k) => p.target[k] === s.target[k]));
  if (s.op === "remove" && kind === "item" && !itemPre) return "preconditions";
  return null;
}

/** Returns null for a valid Suggestion, else {code: "invalid_suggestion", path}. */
export function validateSuggestion(s) {
  const bad = (path) => fail("invalid_suggestion", path);
  const sErr = structureError(s);
  if (sErr !== null) return bad(sErr);
  const kind = targetKind(s.target);
  if (kind === null || !OPS_BY_KIND[kind].includes(s.op)) return bad("target");
  const wantsPosition = s.op === "add" && (kind === "entry_list" || kind === "item_list");
  if (wantsPosition !== (s.position !== null) || positionError(s.position)) return bad("position");
  if (s.placeholders.some(placeholderError)) return bad("placeholders");
  if (s.confirmations.some(confirmationError)) return bad("confirmations");
  if (s.preconditions.some((p) => preconditionShapeError(p) !== null)) return bad("preconditions");
  const e = originalTextError(s.op, s.target, kind, s.original_text)
    || valueError(s.op, s.target, kind, s.original_text, s.value, s.placeholders)
    || relationsError(s, kind)
    || s.preconditions.map((p) => preconditionError(p.target, p.expected)).find(Boolean);
  return e ? bad(e) : null;
}
