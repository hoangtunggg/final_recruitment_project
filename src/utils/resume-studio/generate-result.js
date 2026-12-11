// Reads the answer of POST .../generate and maps reasons to texts / next actions. Pure (no React, no browser APIs).
// The server `message` is never kept or shown: text comes from status / reason_code only.
import { isPlainObject } from "./text-rules.js";
import { validTokens } from "./generate-tokens.js";
import { validateSuggestion } from "./validate-suggestion.js";

const STATUSES = ["ready", "not_supported", "rejected", "unavailable", "over_limit"];
const SOURCE_KINDS = ["user_fact", "title", "skills", "dates"];
const PLANNERS = ["llm", "rules"];
const NONE = { status: "invalid", reasonCode: null, variant: null, sources: [], tokens: [], planner: null };

const sameTarget = (a, b) => ["section", "item_id", "bullet_id", "field"].every((k) => a?.[k] === b?.[k]);

function sourceOk(s) {
  if (!isPlainObject(s) || typeof s.ref !== "string" || !SOURCE_KINDS.includes(s.kind) || typeof s.quote !== "string") return false;
  return s.kind === "user_fact" ? typeof s.fact_id === "string" : isPlainObject(s.target);
}

function variantOk(variant, target) {
  if (validateSuggestion(variant) !== null || variant.grounding !== "generated" || !sameTarget(variant.target, target)) return false;
  if (variant.confirmations.length !== 1 || variant.confirmations[0].type !== "facts_correct") return false;
  if (target.section === "basics") return (variant.op === "add" || variant.op === "replace") && typeof variant.value === "string";
  return variant.op === "add" && typeof variant.value?.id === "string" && typeof variant.value?.text === "string";
}

/** {status, reasonCode, variant, sources, tokens, planner}; a ready answer that breaks any rule is "invalid" (nothing to apply). */
export function readGenerateResult(data, target) {
  if (!isPlainObject(data) || !STATUSES.includes(data.suggestion_status)) return { ...NONE };
  const status = data.suggestion_status;
  const reasonCode = typeof data.reason_code === "string" ? data.reason_code : null;
  const planner = PLANNERS.includes(data.planner) ? data.planner : null; // which planner made the answer; required on a ready one
  if (status !== "ready") return { status, reasonCode, variant: null, sources: [], tokens: [], planner };
  if (planner === null) return { ...NONE };
  const sources = data.sources;
  if (!Array.isArray(sources) || sources.length === 0 || !sources.every(sourceOk) || !variantOk(data.variant, target)) return { ...NONE };
  if (!validTokens(data.tokens, sources, data.variant)) return { ...NONE };
  return { status, reasonCode: null, variant: data.variant, sources, tokens: data.tokens, planner };
}

// reason_code -> key under generate.reasons (several codes share one text)
const REASON_KEY = {
  contains_pii: "contains_pii", injection: "injection", language_mismatch: "language_mismatch", item_full: "item_full", no_candidate: "no_candidate",
  invalid_plan: "invalid_plan", invalid_suggestion: "invalid_suggestion", over_limit: "over_limit", too_many_sources: "too_many_sources",
  target_not_found: "target_not_found", apply_failed: "apply_failed", llm_error: "llm_error", budget: "budget",
};

/** i18n key (cvStudio namespace) of the explanation for a non-ready answer. */
export function generateReasonKey(status, reasonCode, task) {
  if (reasonCode === "insufficient_facts") return `generate.reasons.insufficient_facts_${task === "summary" ? "summary" : "bullet"}`;
  if (Object.hasOwn(REASON_KEY, reasonCode ?? "")) return `generate.reasons.${REASON_KEY[reasonCode]}`;
  return `generate.status.${STATUSES.includes(status) && status !== "ready" ? status : "invalid"}`;
}

const NO_ACTION = new Set(["item_full", "target_not_found", "over_limit", "too_many_sources", "invalid"]);
const RETRY = new Set(["llm_error", "budget"]);
// A summary has no facts to change and no quota refund on these, so asking again gets the same answer: offer nothing.
const SAME_ANSWER_SUMMARY = new Set(["insufficient_facts", "no_candidate", "contains_pii", "injection", "language_mismatch"]);

/** "edit_facts" | "retry" | "none"; a summary has no facts to edit, so it can only retry (and only where a retry can differ). */
export function reasonAction(reasonCode, task = "bullet") {
  if (typeof reasonCode !== "string" || NO_ACTION.has(reasonCode) || (task === "summary" && SAME_ANSWER_SUMMARY.has(reasonCode))) return "none";
  return RETRY.has(reasonCode) || task === "summary" ? "retry" : "edit_facts";
}

/** Rows of the sources list: {ref, kindKey, quote, place, missing}; place = {section, itemNumber, bulletNumber} in the saved CV. */
export function sourceRows(sources, savedResume) {
  return (Array.isArray(sources) ? sources : []).map((s) => {
    const row = { ref: s.ref, kindKey: `generate.kinds.${s.kind}`, quote: s.quote, place: null, missing: false };
    if (s.kind === "user_fact" || !s.target) return row;
    const list = savedResume?.[s.target.section] ?? [];
    const index = list.findIndex((item) => item.id === s.target.item_id);
    if (index < 0) return { ...row, missing: true };
    let bulletNumber = null;
    if (s.target.bullet_id) {
      const b = (list[index].bullets ?? []).findIndex((x) => x.id === s.target.bullet_id);
      if (b < 0) return { ...row, missing: true };
      bulletNumber = b + 1;
    }
    return { ...row, place: { section: s.target.section, itemNumber: index + 1, bulletNumber } };
  });
}

/** A generated suggestion is applied only with at least one source on screen. */
export const canApplyGenerated = (suggestion, sources) =>
  suggestion?.grounding !== "generated" || (Array.isArray(sources) && sources.length > 0);

/** What the stale notice offers: "review" (whole CV) | "section" | "regenerate". */
export function staleActionOf(origin) {
  if (origin?.kind === "section") return "section";
  return origin?.kind === "generated" ? "regenerate" : "review";
}

/** i18n key (cvStudio) of the label saying who assembled the suggestion; null for an unknown planner. Rules are never called AI. */
export const plannerKey = (planner) => (PLANNERS.includes(planner) ? `generate.planner.${planner}` : null);
