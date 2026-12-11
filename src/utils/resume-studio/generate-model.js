// "Gợi ý bullet" / "Gợi ý summary": facts typed by the user, checks before sending, request body and entry rules.
// Pure (no React, no browser APIs). Facts exist only in memory: nothing here stores or logs them.
import { featureOn } from "./apply-flow.js";
import { MAX_FACT_CHARS, collapse, factProblems } from "./fact-checks.js";
import { isBlank } from "./text-rules.js";

export { MAX_FACT_CHARS, factProblems };

export const FACT_SLOTS = Object.freeze(["what", "how", "result", "other", "other"]);
export const MAX_FACTS = 5;
export const MAX_ITEM_BULLETS = 20;
export const MAX_CV_BULLETS = 60;
export const SUMMARY_TARGET = Object.freeze({ section: "basics", item_id: null, bullet_id: null, field: "summary" });
const TASKS = ["bullet", "summary"];

const BULLET_SECTIONS = ["experience", "projects"];

export function bulletTarget(section, itemId) {
  if (!BULLET_SECTIONS.includes(section)) throw new TypeError("bullets exist in experience and projects only");
  return { section, item_id: itemId, bullet_id: null, field: "bullets" };
}

/** [{id:"fact_1", text}]: first 5 slots, whitespace collapsed, blanks dropped, ids by order of the kept facts. */
export function buildFacts(slots) {
  const texts = (Array.isArray(slots) ? slots.slice(0, MAX_FACTS) : []).map(collapse).filter((t) => !isBlank(t));
  return texts.map((text, i) => ({ id: `fact_${i + 1}`, text }));
}

const bulletCount = (item) => (Array.isArray(item?.bullets) ? item.bullets.length : 0);
const nonBlank = (v) => typeof v === "string" && !isBlank(v);

/** Upper bound of the sources the AI can use for a summary (titles, 2 bullets per item, education, first 2 skills groups, facts: the AI rules of generation_sources.py). */
export function summarySourceEstimate(resume, factCount = 0) {
  const items = [...(resume?.experience ?? []), ...(resume?.projects ?? [])].slice(0, 4);
  let total = Math.max(0, factCount);
  for (const item of items) {
    const bullets = (item.bullets ?? []).filter((b) => nonBlank(b?.text)).length;
    total += (nonBlank(item.title ?? item.name) ? 1 : 0) + Math.min(2, bullets);
  }
  total += (resume?.education ?? []).slice(0, 2).filter((e) => [e.degree, e.major, e.school].some(nonBlank)).length;
  total += (resume?.skills ?? []).slice(0, 2).filter((g) => Array.isArray(g.items) && g.items.length > 0).length;
  return total;
}

/** Facts are built facts ({id, text}); `savedResume` supplies the own name and the summary sources. */
export function canSubmit(task, facts, savedResume) {
  if (!TASKS.includes(task) || !Array.isArray(facts) || facts.length > MAX_FACTS) return false;
  const fullName = savedResume?.basics?.full_name ?? null;
  if (facts.some((f) => factProblems(f.text, { fullName }).length > 0)) return false;
  return task === "bullet" ? facts.length >= 1 : summarySourceEstimate(savedResume, facts.length) >= 2;
}

/** {task, target, facts} to send, or null while the AI would refuse (too few sources: facts + CV sources) or a fact has a problem. */
export function generateRequest({ task, facts, resume, itemRef }) {
  if (!canSubmit(task, facts, resume)) return null;
  return { task, target: task === "bullet" ? bulletTarget(itemRef?.section, itemRef?.itemId) : SUMMARY_TARGET, facts };
}

/** Exactly {revision, task, target, user_facts, ui_language}. */
export function generateBody({ revision, task, target, facts, uiLanguage }) {
  if (!TASKS.includes(task)) throw new TypeError("unknown task");
  return { revision, task, target, user_facts: facts, ui_language: uiLanguage };
}

function totalBullets(resume) {
  return [...(resume?.experience ?? []), ...(resume?.projects ?? [])].reduce((n, item) => n + bulletCount(item), 0);
}

/** {show, enabled, reason, hint}: reasons in order consent, contract, dirty, unsaved_item, item_full, running. `hint` "no_sources" =
 * the saved CV alone cannot feed a summary (the button stays enabled: the dialog lets facts make up the difference). */
export function generateEntry({ flag, capabilities, consentGranted, contractOk, dirty, running, serverOff, task, savedResume, itemRef, factCount = 0 }) {
  const hidden = { show: false, enabled: false, reason: null, hint: null };
  if (!flag || serverOff || !featureOn(capabilities, "generate")) return hidden;
  if (task === "bullet" && !BULLET_SECTIONS.includes(itemRef?.section)) return hidden;
  const item = task === "bullet" ? (savedResume?.[itemRef?.section] ?? []).find((x) => x.id === itemRef?.itemId) : null;
  let reason = null;
  if (consentGranted !== true) reason = "consent";
  else if (!contractOk) reason = "contract";
  else if (dirty) reason = "dirty";
  else if (task === "bullet" && !item) reason = "unsaved_item";
  else if (task === "bullet" && (bulletCount(item) >= MAX_ITEM_BULLETS || totalBullets(savedResume) >= MAX_CV_BULLETS)) reason = "item_full";
  else if (running) reason = "running";
  const hint = task === "summary" && summarySourceEstimate(savedResume, factCount) < 2 ? "no_sources" : null;
  return { show: true, enabled: reason === null, reason, hint };
}
