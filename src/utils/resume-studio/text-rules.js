// String rules shared by Resume and Suggestion validation (mirror of ai-service text_rules.py).
// Length counts code points; no trim, no NFC/NFD; regexes are anchored on the whole string.
export const INPUT_MAX_LEN = 2000;

const ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const DATE_RE = /^[0-9]{4}(?:-[0-9]{2})?$/;
const URL_RE = /^https?:\/\/[^ \u00a0]+$/;

export const codePointLength = (s) => [...s].length;

export function hasForbiddenChars(s, allowNewline = false) {
  for (const ch of s) {
    const o = ch.codePointAt(0);
    if ((o >= 0xd800 && o <= 0xdfff) || o === 0x7f) return true;
    if (o < 0x20 && !(allowNewline && o === 0x0a)) return true;
  }
  return false;
}

/** Blank = only space, NBSP and "\n" (empty counts as blank). */
export function isBlank(s) {
  for (const ch of s) if (ch !== " " && ch !== "\u00a0" && ch !== "\n") return false;
  return true;
}

export function isValidText(s, maxLen, allowNewline = false) {
  if (typeof s !== "string") return false;
  const n = codePointLength(s);
  return n >= 1 && n <= maxLen && !isBlank(s) && !hasForbiddenChars(s, allowNewline);
}

export const isValidId = (s) => typeof s === "string" && ID_RE.test(s);

export function isValidDate(s, allowPresent = false) {
  if (typeof s !== "string") return false;
  if (allowPresent && s === "present") return true;
  if (!DATE_RE.test(s)) return false;
  const year = Number(s.slice(0, 4));
  if (year < 1900 || year > 2100) return false;
  if (s.length === 4) return true;
  const month = Number(s.slice(5, 7));
  return month >= 1 && month <= 12;
}

export const isValidUrl = (s) => isValidText(s, 500) && URL_RE.test(s);

/** User input for a placeholder: S(2000), no "[" or "]", no forbidden chars (newline included). */
export const isValidInputText = (s) => isValidText(s, INPUT_MAX_LEN) && !s.includes("[") && !s.includes("]");

export const isPlainObject = (v) => {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
};

/** Assigns an own property even for the key "__proto__". */
export function setOwn(obj, key, value) {
  Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

const DATE_KEYS = new Set(["start_date", "end_date", "date"]);
const escapeRegex = (s) => s.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&");

/** Fresh copy of `node` with fn(key, string) applied to every string except values of the key `id`. */
export function mapStrings(node, fn, key = null) {
  if (typeof node === "string") return fn(key, node);
  if (Array.isArray(node)) return node.map((v) => mapStrings(v, fn, key));
  if (isPlainObject(node)) {
    const out = {};
    for (const [k, v] of Object.entries(node)) setOwn(out, k, k === "id" ? v : mapStrings(v, fn, k));
    return out;
  }
  return node;
}

/**
 * Replaces every token (Map token -> string) in ONE pass: inserted text is never rescanned and is used literally.
 * dateFill (tests/validation only): tokens inside date fields get dateFill instead of their value.
 */
export function replaceTokens(node, tokens, key = null, dateFill = null) {
  if (tokens.size === 0) return mapStrings(node, (k, s) => s, key);
  const pattern = new RegExp([...tokens.keys()].map(escapeRegex).join("|"), "g");
  return mapStrings(node, (k, s) => s.replace(
    pattern,
    (m) => (dateFill !== null && DATE_KEYS.has(k) ? dateFill : tokens.get(m)),
  ), key);
}

export function countToken(node, token, key = null) {
  let total = 0;
  mapStrings(node, (k, s) => { total += s.split(token).length - 1; return s; }, key);
  return total;
}
