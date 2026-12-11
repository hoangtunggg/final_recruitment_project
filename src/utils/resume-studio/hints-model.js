// "Gợi ý cách viết": fixed hint codes with fixed vi/en texts that the server found by rules. Pure (no React, no browser APIs).
// A hint never carries CV text and never an edit: the model keeps closed keys, bounded strings and targets that exist in the saved CV.
import { featureOn } from "./apply-flow.js";

export const BULLET_CODES = Object.freeze(["bullet_first_person", "bullet_weak_verb", "bullet_no_action_verb", "bullet_no_number", "bullet_too_long"]);
export const ITEM_CODES = Object.freeze(["item_no_result"]);
export const SUMMARY_CODES = Object.freeze(["summary_missing", "summary_no_title", "summary_no_years", "summary_no_skills"]);
export const HINT_CODES = Object.freeze([...BULLET_CODES, ...ITEM_CODES, ...SUMMARY_CODES]);

const ITEM_SECTIONS = ["experience", "projects"];
const MAX_HINTS = 250;
const MAX_TEXT = 300;
const MAX_VERSION = 64;

/** Error descriptor for an answer written for another revision (describeStudioError maps the code). */
export const HINTS_REVISION_CHANGED = Object.freeze({ code: "hints_revision_changed" });

export class HintsShapeError extends Error {
  constructor() {
    super("unexpected hints answer");
    this.name = "HintsShapeError";
    this.code = "ai_bad_response";
  }
}

/** Body of POST .../hints: the revision and nothing else (the server reads the saved CV itself). */
export const hintsBody = ({ revision }) => ({ revision });

const isText = (v) => typeof v === "string" && v.trim() !== "" && v.length <= MAX_TEXT;
const isPair = (v) => v !== null && typeof v === "object" && isText(v.vi) && isText(v.en);
const idOf = (v) => (typeof v === "string" && v !== "" && v.length <= 100 ? v : null);
const textOf = (v) => (typeof v === "string" ? v : "");

const itemsOf = (resume, section) => (Array.isArray(resume?.[section]) ? resume[section] : []);
const bulletsOf = (item) => (Array.isArray(item?.bullets) ? item.bullets : []);
const itemBullets = (item) => bulletsOf(item).map((b) => [b.id, textOf(b.text)]);

/** Does the target belong to a code of this kind and exist in the saved CV? */
function targetOk(code, t, resume) {
  if (SUMMARY_CODES.includes(code)) return t.section === "basics" && t.itemId === null && t.bulletId === null && t.field === "summary";
  if (!ITEM_SECTIONS.includes(t.section) || t.itemId === null) return false;
  const item = itemsOf(resume, t.section).find((i) => i.id === t.itemId);
  if (!item) return false;
  if (ITEM_CODES.includes(code)) return t.bulletId === null && t.field === "bullets";
  return t.field === "text" && t.bulletId !== null && bulletsOf(item).some((b) => b.id === t.bulletId);
}

function normalizeHint(raw, resume) {
  if (raw === null || typeof raw !== "object" || !HINT_CODES.includes(raw.code)) return null;
  const rt = raw.target;
  if (rt === null || typeof rt !== "object" || !isPair(raw.message)) return null;
  const target = {
    section: typeof rt.section === "string" ? rt.section : null,
    itemId: rt.item_id === null ? null : idOf(rt.item_id),
    bulletId: rt.bullet_id === null ? null : idOf(rt.bullet_id),
    field: typeof rt.field === "string" ? rt.field : null,
  };
  if (!targetOk(raw.code, target, resume)) return null;
  const example = SUMMARY_CODES.includes(raw.code) && isPair(raw.example) ? { vi: raw.example.vi, en: raw.example.en } : null;
  return { code: raw.code, target, message: { vi: raw.message.vi, en: raw.message.en }, example };
}

/** Texts of the saved CV the hints were computed from; later edits are compared against these. */
function snapshotOf(resume) {
  const items = {};
  for (const section of ITEM_SECTIONS) for (const item of itemsOf(resume, section)) items[`${section}/${item.id}`] = itemBullets(item);
  return { summary: textOf(resume?.basics?.summary), items };
}

/**
 * {documentRevision, hintsVersion, hints, saved}: unknown keys are dropped; a hint with an unknown code, a bad string or a target
 * that is not in `savedResume` is dropped (not an error). @throws {HintsShapeError} when the answer itself is not the contract's shape.
 */
export function normalizeHints(data, savedResume) {
  const ok = data !== null && typeof data === "object" && Number.isInteger(data.document_revision) && Array.isArray(data.hints) &&
    typeof data.hints_version === "string" && data.hints_version.length <= MAX_VERSION;
  if (!ok) throw new HintsShapeError();
  const seen = new Set();
  const hints = [];
  for (const raw of data.hints) {
    const hint = normalizeHint(raw, savedResume);
    if (!hint) continue;
    const key = `${hint.code}|${hint.target.section}|${hint.target.itemId}|${hint.target.bulletId}`;
    if (seen.has(key) || hints.length >= MAX_HINTS) continue;
    seen.add(key);
    hints.push(hint);
  }
  return { documentRevision: data.document_revision, hintsVersion: data.hints_version, hints, saved: snapshotOf(savedResume) };
}

/** {summary, bullet(id), item(id)}: the hints of the summary, of one bullet and of one item, in answer order. */
export function groupHints(result) {
  const by = (pick) => {
    const map = new Map();
    for (const h of result.hints) {
      const key = pick(h);
      if (key !== null) map.set(key, [...(map.get(key) ?? []), h]);
    }
    return (id) => map.get(id) ?? [];
  };
  const bullet = by((h) => (BULLET_CODES.includes(h.code) ? h.target.bulletId : null));
  const item = by((h) => (ITEM_CODES.includes(h.code) ? h.target.itemId : null));
  return { summary: result.hints.filter((h) => SUMMARY_CODES.includes(h.code)), bullet, item };
}

const draftBullet = (draft, bulletId) => {
  for (const section of ITEM_SECTIONS) for (const item of itemsOf(draft, section)) for (const [id, text] of itemBullets(item)) if (id === bulletId) return text;
  return null;
};
const snapBullet = (result, bulletId) => {
  for (const list of Object.values(result.saved.items)) for (const [id, text] of list) if (id === bulletId) return text;
  return null;
};

/** True when the bullet is gone or its text is no longer the one the hints were computed from. */
export const staleFor = (result, draft, bulletId) => {
  const was = snapBullet(result, bulletId);
  return was === null || was !== draftBullet(draft, bulletId);
};

/** True when any bullet of the item was edited, added or removed since the hints. */
export function staleItem(result, draft, section, itemId) {
  const was = result.saved.items[`${section}/${itemId}`];
  const item = itemsOf(draft, section).find((i) => i.id === itemId);
  return !was || !item || JSON.stringify(was) !== JSON.stringify(itemBullets(item));
}

export const staleSummary = (result, draft) => result.saved.summary !== textOf(draft?.basics?.summary);

/** Everything the editor needs: null without an answer; each view is null when there is nothing to show there. */
export function hintViews(result, draft) {
  if (!result) return null;
  const group = groupHints(result);
  const view = (hints, stale) => (hints.length === 0 ? null : { hints, stale: stale() });
  return {
    summary: view(group.summary, () => staleSummary(result, draft)),
    bullet: (id) => view(group.bullet(id), () => staleFor(result, draft, id)),
    item: (section, id) => view(group.item(id), () => staleItem(result, draft, section, id)),
  };
}

/** Text of a {vi, en} pair for the interface language (anything but "en…" reads as vi). */
export const textFor = (pair, language) => (pair ? (String(language ?? "").startsWith("en") ? pair.en : pair.vi) : "");

/** {show, enabled, reason}: hidden without the flag, features.hints or the consent (or after a 404); reasons: contract, dirty, running. */
export function hintsEntry({ flag, capabilities, consentGranted, contractOk, dirty, running, serverOff }) {
  if (!flag || serverOff || !featureOn(capabilities, "hints") || consentGranted !== true) return { show: false, enabled: false, reason: null };
  const reason = !contractOk ? "contract" : dirty ? "dirty" : running ? "running" : null;
  return { show: true, enabled: reason === null, reason };
}

/** Hints start only from an enabled entry, on a loaded revision, with no other run in flight. */
export const canStartHints = ({ enabled, documentId, revision, busy }) => Boolean(enabled) && Boolean(documentId) && revision != null && !busy;

/** "drop" (aborted or another document / revision on screen) | "changed" (answer for another revision) | "accept". */
export function hintsAnswerAction({ live, revision, answerRevision }) {
  if (!live) return "drop";
  return answerRevision === revision ? "accept" : "changed";
}

const EMPTY_HINTS = Object.freeze({ documentId: null, result: null, error: null });

/** State of one document: writing for document B drops what document A held (an answer never carries to another document). */
export function putHintsState(prev, id, patch) {
  return { documentId: id, result: prev?.documentId === id ? prev.result : null, error: null, ...patch };
}

/** What the screen may show for `documentId`: another document's answer or error is never shown. */
export function ownHintsState(state, documentId) {
  return state && state.documentId === (documentId ?? null) ? state : EMPTY_HINTS;
}
