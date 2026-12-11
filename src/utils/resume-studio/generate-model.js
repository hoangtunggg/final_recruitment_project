// "Gợi ý bullet" / "Gợi ý summary": facts typed by the user, checks before sending, request body and entry rules.
// Pure (no React, no browser APIs). Facts exist only in memory: nothing here stores or logs them.
import { featureOn } from "./apply-flow.js";
import { codePointLength, hasForbiddenChars, isBlank } from "./text-rules.js";

export const FACT_SLOTS = Object.freeze(["what", "how", "result", "other", "other"]);
export const MAX_FACTS = 5;
export const MAX_FACT_CHARS = 500;
export const MAX_ITEM_BULLETS = 20;
export const MAX_CV_BULLETS = 60;
export const SUMMARY_TARGET = Object.freeze({ section: "basics", item_id: null, bullet_id: null, field: "summary" });
const TASKS = ["bullet", "summary"];

export function bulletTarget(section, itemId) {
  if (section !== "experience" && section !== "projects") throw new TypeError("bullets exist in experience and projects only");
  return { section, item_id: itemId, bullet_id: null, field: "bullets" };
}

const collapse = (text) => String(text ?? "").replace(/\s+/gu, " ").trim();

/** [{id:"fact_1", text}]: first 5 slots, whitespace collapsed, blanks dropped, ids by order of the kept facts. */
export function buildFacts(slots) {
  const texts = (Array.isArray(slots) ? slots.slice(0, MAX_FACTS) : []).map(collapse).filter((t) => !isBlank(t));
  return texts.map((text, i) => ({ id: `fact_${i + 1}`, text }));
}

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/u;
const URL_LIKE = /https?:\/\/|www\.|\b[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:com|vn|net|org|io|dev|app|me|co|info|biz|edu)\b/iu;
const PHONE_RUN = /\+?\d[\d\s.()-]*\d/gu;
const norm = (s) => s.normalize("NFC").toLocaleLowerCase();

function hasPhone(text) {
  return (text.match(PHONE_RUN) ?? []).some((run) => run.replace(/\D/gu, "").length >= 9);
}

/** Problems of one fact (subset of too_long, invalid_chars, email, phone, url, name). Nothing is sent while any remains. */
export function factProblems(text, { fullName = null } = {}) {
  const value = collapse(text);
  const out = [];
  if (codePointLength(value) > MAX_FACT_CHARS) out.push("too_long");
  if (hasForbiddenChars(value)) out.push("invalid_chars");
  if (EMAIL.test(value)) out.push("email");
  if (hasPhone(value)) out.push("phone");
  if (URL_LIKE.test(value)) out.push("url");
  const name = typeof fullName === "string" ? collapse(fullName) : "";
  if (name.split(" ").length >= 2 && norm(value).includes(norm(name))) out.push("name");
  return out;
}

const bulletCount = (item) => (Array.isArray(item?.bullets) ? item.bullets.length : 0);
const nonBlank = (v) => typeof v === "string" && !isBlank(v);

/** Upper bound of the sources the AI can use for a summary (titles, 2 bullets per item, education, one skills group, facts). */
export function summarySourceEstimate(resume, factCount = 0) {
  const items = [...(resume?.experience ?? []), ...(resume?.projects ?? [])].slice(0, 4);
  let total = Math.max(0, factCount);
  for (const item of items) {
    const bullets = (item.bullets ?? []).filter((b) => nonBlank(b?.text)).length;
    total += (nonBlank(item.title ?? item.name) ? 1 : 0) + Math.min(2, bullets);
  }
  total += (resume?.education ?? []).slice(0, 2).filter((e) => [e.degree, e.major, e.school].some(nonBlank)).length;
  if ((resume?.skills ?? []).some((g) => Array.isArray(g.items) && g.items.length > 0)) total += 1;
  return total;
}

/** Facts are built facts ({id, text}); `savedResume` supplies the own name and the summary sources. */
export function canSubmit(task, facts, savedResume) {
  if (!TASKS.includes(task) || !Array.isArray(facts) || facts.length > MAX_FACTS) return false;
  const fullName = savedResume?.basics?.full_name ?? null;
  if (facts.some((f) => factProblems(f.text, { fullName }).length > 0)) return false;
  return task === "bullet" ? facts.length >= 1 : summarySourceEstimate(savedResume, facts.length) >= 2;
}

/** Exactly {revision, task, target, user_facts, ui_language}. */
export function generateBody({ revision, task, target, facts, uiLanguage }) {
  if (!TASKS.includes(task)) throw new TypeError("unknown task");
  return { revision, task, target, user_facts: facts, ui_language: uiLanguage };
}

function totalBullets(resume) {
  return [...(resume?.experience ?? []), ...(resume?.projects ?? [])].reduce((n, item) => n + bulletCount(item), 0);
}

/** {show, enabled, reason}: reasons in order consent, contract, dirty, unsaved_item, item_full, no_sources, running. */
export function generateEntry({ flag, capabilities, consentGranted, contractOk, dirty, running, serverOff, task, savedResume, itemRef, factCount = 0 }) {
  if (!flag || serverOff || !featureOn(capabilities, "generate")) return { show: false, enabled: false, reason: null };
  const item = task === "bullet" ? (savedResume?.[itemRef?.section] ?? []).find((x) => x.id === itemRef?.itemId) : null;
  let reason = null;
  if (consentGranted !== true) reason = "consent";
  else if (!contractOk) reason = "contract";
  else if (dirty) reason = "dirty";
  else if (task === "bullet" && !item) reason = "unsaved_item";
  else if (task === "bullet" && (bulletCount(item) >= MAX_ITEM_BULLETS || totalBullets(savedResume) >= MAX_CV_BULLETS)) reason = "item_full";
  else if (task === "summary" && summarySourceEstimate(savedResume, factCount) < 2) reason = "no_sources";
  else if (running) reason = "running";
  return { show: true, enabled: reason === null, reason };
}
