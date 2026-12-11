// Pure reducer for the parse confirmation screen. Nothing here is persisted; labels exist only on this screen.
// Rules (phase 07, requirement 4): edited field loses its confidence label; language must be picked when the parser
// warned `language_uncertain`; a home-address-like location needs an explicit "this is only a province/city"
// confirmation (a heuristic can be wrong); a null name must be typed; the user must confirm the whole form before
// saving, and any later edit asks for that confirmation again.
import { isBlank } from "./text-rules.js";
import { validateResume } from "./validate-resume.js";

const ADDRESS_WORDS = [
  "số nhà", "ngõ", "ngách", "hẻm", "hem", "đường", "(?<!thành )phố", "phường", "xã", "thôn", "tổ", "khu phố", "quận", "huyện",
  "street", "st", "road", "rd", "avenue", "ave", "lane", "alley", "ward", "district", "block", "floor",
];
const ADDRESS_RE = new RegExp(`(?:^|[^\\p{L}])(?:${ADDRESS_WORDS.join("|")})(?=[^\\p{L}]|$)`, "iu");

/** Heuristic: house number, street/ward/district words, or 3+ comma-separated parts. */
export function looksLikeHomeAddress(location) {
  if (typeof location !== "string" || location.trim() === "") return false;
  return /\d/.test(location) || ADDRESS_RE.test(location) || location.split(",").length > 2;
}

const hasWarning = (warnings, code) => (warnings ?? []).some((w) => w.code === code);

const isLineNumber = (n) => Number.isInteger(n) && n >= 1; // source lines are numbered from 1

// Low-confidence OCR places come only as warnings (the server never sends a score): target null = source lines, a string target = a field path.
function lowOcrFrom(warnings) {
  const lines = new Set();
  const keys = new Set();
  for (const w of warnings ?? []) {
    if (w?.code !== "low_ocr_confidence") continue;
    if (w.target === null || w.target === undefined) {
      for (const n of Array.isArray(w.lines) ? w.lines : []) if (isLineNumber(n)) lines.add(n);
    } else if (typeof w.target === "string") keys.add(w.target);
  }
  return { lines, keys };
}

/** Warnings for the summary list: every low_ocr_confidence entry becomes one item `{code, count}` (count = marked source lines; without a document-level entry, the number of marked places). */
export function summaryWarnings(state) {
  const out = [];
  let merged = false;
  for (const w of state.warnings) {
    if (w.code !== "low_ocr_confidence") out.push(w);
    else if (!merged) {
      merged = true;
      out.push({ code: w.code, count: state.lowOcrLines.size || state.lowOcrKeys.size || 1 });
    }
  }
  return out;
}

export function createConfirmationState(parseResponse) {
  const { resume, field_confidence: confidence, warnings, unassigned_lines: unassigned } = parseResponse;
  const low = lowOcrFrom(warnings);
  const uncertain = hasWarning(warnings, "language_uncertain");
  return {
    resume: structuredClone(resume),
    confidence: { ...(confidence ?? {}) },
    warnings: warnings ?? [],
    unassignedLines: unassigned ?? [],
    ocrUsed: parseResponse.extraction_info?.ocr_used === true,
    lowOcrLines: low.lines,
    lowOcrKeys: low.keys,
    languageUncertain: uncertain,
    language: uncertain ? null : resume.language,
    reviewed: false,
    locationConfirmed: false,
  };
}

// The location confirmation only holds while the confirmed text is unchanged.
const sameLocation = (state, resume) => state.locationConfirmed && resume.basics.location === state.resume.basics.location;

function setIn(node, path, value) {
  if (path.length === 0) return value;
  const [head, ...rest] = path;
  if (Array.isArray(node)) return node.map((x, i) => (i === head ? setIn(x, rest, value) : x));
  return { ...node, [head]: setIn(node[head], rest, value) };
}

// Drops the edited key, everything below it and the list-level labels above it (e.g. "basics/links", ".../bullets").
function dropConfidence(confidence, key) {
  const parents = new Set();
  const parts = String(key).split("/");
  for (let i = 1; i < parts.length; i += 1) parents.add(parts.slice(0, i).join("/"));
  return Object.fromEntries(Object.entries(confidence).filter(([k]) => k !== key && !k.startsWith(`${key}/`) && !parents.has(k)));
}

// Same rule as dropConfidence for the low-OCR field marks (the user has now looked at and changed that text), parents included.
function dropLow(keys, key) {
  const parts = String(key).split("/");
  const parents = new Set(parts.slice(1).map((_, i) => parts.slice(0, i + 1).join("/")));
  return new Set([...keys].filter((k) => k !== key && !k.startsWith(`${key}/`) && !parents.has(k)));
}

/** Actions: edit_field{path,confidenceKey,value} | replace_resume{resume,confidenceKey} | set_language | set_reviewed | confirm_location. */
export function confirmationReducer(state, action) {
  switch (action.type) {
    case "edit_field": {
      const value = action.value === "" ? null : action.value;
      const resume = setIn(state.resume, action.path, value);
      return { ...state, resume, confidence: dropConfidence(state.confidence, action.confidenceKey), lowOcrKeys: dropLow(state.lowOcrKeys, action.confidenceKey), reviewed: false, locationConfirmed: sameLocation(state, resume) };
    }
    case "replace_resume":
      return { ...state, resume: action.resume, confidence: dropConfidence(state.confidence, action.confidenceKey), lowOcrKeys: dropLow(state.lowOcrKeys, action.confidenceKey), reviewed: false, locationConfirmed: sameLocation(state, action.resume) };
    case "set_language":
      return { ...state, language: action.language, confidence: dropConfidence(state.confidence, "language"), reviewed: false };
    case "set_reviewed":
      return { ...state, reviewed: Boolean(action.reviewed) };
    case "confirm_location":
      return { ...state, locationConfirmed: Boolean(action.confirmed) };
    default:
      return state;
  }
}

export function getBlockers(state) {
  const blockers = [];
  const { basics } = state.resume;
  if (state.language === null) blockers.push("language_required");
  if (basics.full_name === null || isBlank(basics.full_name)) blockers.push("name_required");
  if (looksLikeHomeAddress(basics.location) && !state.locationConfirmed) blockers.push("location_is_address");
  if (!state.reviewed) blockers.push("not_reviewed");
  if (state.language !== null && validateResume({ ...state.resume, language: state.language }) !== null) blockers.push("invalid_resume");
  return blockers;
}

export const canSave = (state) => getBlockers(state).length === 0;

/** Resume to send to the backend (chosen language applied, no confidence data). Throws when saving is not allowed. */
export function buildResumeToSave(state) {
  if (!canSave(state)) throw new Error("confirmation incomplete");
  return { ...structuredClone(state.resume), language: state.language };
}
