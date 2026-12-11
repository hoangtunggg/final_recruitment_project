// Checks the `tokens[]` provenance list of a ready generate answer (gen.v3). Pure. A list that breaks any rule is refused whole:
// the word diff is only drawn from provenance that adds up to the suggestion text.
import { isPlainObject } from "./text-rules.js";

export const MAX_TOKENS = 80;
export const PLACEHOLDER_KEYS = ["metric", "result"];
const ORIGINS = ["source", "allowlist", "placeholder", "computed"];
const REF_RE = /^[fc][0-9]{1,2}$/;
const isIndex = (n) => Number.isInteger(n) && n >= 0;
// The AI counts offsets and lengths in Unicode code points (Python str), not in UTF-16 units: slice the same way.
export const cpLength = (s) => Array.from(s).length;
export const cpSlice = (s, start, end) => Array.from(s).slice(start, end).join("");
const variantText = (variant) => (typeof variant?.value === "string" ? variant.value : variant?.value?.text);

function rangeOk(t, quote) {
  return isIndex(t.start) && isIndex(t.end) && t.start < t.end && t.end <= cpLength(quote);
}

function tokenOk(t, bySources) {
  if (!isPlainObject(t) || typeof t.text !== "string" || cpLength(t.text) < 1 || cpLength(t.text) > 800 || /[\r\n]/.test(t.text)) return false;
  if (!ORIGINS.includes(t.origin) || !Array.isArray(t.refs) || t.refs.length > 4) return false;
  if (!t.refs.every((r) => typeof r === "string" && REF_RE.test(r) && bySources.has(r))) return false;
  const rule = typeof t.rule === "string" ? t.rule : null;
  const own = t.refs.length === 1 ? bySources.get(t.refs[0]) : null;
  const unset = t.start === null && t.end === null;
  if (t.origin === "computed") return t.refs.length >= 1 && t.refs.every((r) => bySources.get(r).kind === "dates") && unset;
  if (t.origin === "placeholder") return t.refs.length === 0 && unset && PLACEHOLDER_KEYS.includes(rule);
  if (t.origin === "allowlist" && !rule?.startsWith("verb:")) return t.refs.length === 0 && unset;
  if (!own || own.kind === "dates" || !rangeOk(t, own.quote)) return false;
  if (t.origin === "allowlist") return true; // verb: the replaced range of the source; the text is the new word
  const piece = cpSlice(own.quote, t.start, t.end);
  return rule === "case" ? piece.toLowerCase() === t.text.toLowerCase() : piece === t.text;
}

/** true when `tokens` is a valid provenance list for `variant` and `sources`. */
export function validTokens(tokens, sources, variant) {
  if (!Array.isArray(tokens) || tokens.length < 1 || tokens.length > MAX_TOKENS || !Array.isArray(sources)) return false;
  const bySources = new Map(sources.map((s) => [s.ref, s]));
  if (!tokens.every((t) => tokenOk(t, bySources))) return false;
  if (tokens.map((t) => t.text).join("") !== variantText(variant)) return false;
  const found = tokens.filter((t) => t.origin === "placeholder");
  const declared = Array.isArray(variant?.placeholders) ? variant.placeholders : [];
  return found.length === declared.length && found.every((t, i) => t.text === declared[i].token && t.rule === declared[i].key);
}
