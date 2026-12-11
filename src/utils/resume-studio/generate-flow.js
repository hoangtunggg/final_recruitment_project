// Decisions behind "Gợi ý bullet / summary" that the hooks and dialogs call. Pure (no React, no browser state except AbortController).
// Facts and generated text are never stored here: finishGenerate asks the owner to clear them.
import { canApplyGenerated } from "./generate-result.js";
import { isValidInputText } from "./text-rules.js";

/** Origin of a suggestion made from the user's facts: a stale apply then offers "generate again". */
export const ORIGIN_GENERATED = Object.freeze({ kind: "generated" });
/** Error descriptor shown when the answer was written for another revision (describeStudioError maps the code). */
export const REVISION_CHANGED = Object.freeze({ code: "generate_revision_changed" });

/** "drop" (aborted / another document or revision on screen: say nothing) | "changed" (answer for another revision) | "accept". */
export function answerAction({ live, revision, data }) {
  if (!live) return "drop";
  return data?.document_revision === revision ? "accept" : "changed";
}

/**
 * One abortable run at a time. `begin()` supersedes the previous run; `run.live(isCurrent)` is false once the run was aborted,
 * superseded or its ticket is stale; `run.end()` frees the slot (true only for the newest run); `dispose()` is the unmount cleanup.
 */
export function createRunSlot() {
  let current = null;
  const abort = () => {
    if (!current) return false;
    current.abort();
    current = null;
    return true;
  };
  return {
    get active() {
      return current !== null;
    },
    begin() {
      abort();
      const mine = new AbortController();
      current = mine;
      return {
        signal: mine.signal,
        live: (isCurrent = true) => current === mine && !mine.signal.aborted && isCurrent === true,
        end() {
          if (current !== mine) return false;
          current = null;
          return true;
        },
      };
    },
    abort,
    dispose: abort,
  };
}

/** Close / use / cancel of a generate dialog: stop the call, drop the answer, forget the typed facts. */
export function finishGenerate(gen, clearFacts) {
  gen.cancel();
  gen.discard();
  clearFacts();
}

/** "Dùng gợi ý này": the variant goes through the shared apply path with its origin and its sources. */
export const generatedApply = (request) => (outcome) => request(outcome.variant, ORIGIN_GENERATED, outcome.sources, outcome.tokens, outcome.planner);

/** {[key]: "empty" | "invalid" | "ok"} for each placeholder: a blank input is "empty", one holding "[" or "]" is "invalid". */
export function placeholderState(suggestion, inputs) {
  return Object.fromEntries(suggestion.placeholders.map((p) => {
    const value = inputs?.[p.key] ?? "";
    return [p.key, value.trim() === "" ? "empty" : isValidInputText(value) ? "ok" : "invalid"];
  }));
}

/** Apply button of the suggestion dialog: every placeholder filled and valid, every confirmation ticked, and a generated suggestion has sources. */
export function applyReady({ suggestion, inputs, ticked, sources }) {
  const filled = Object.values(placeholderState(suggestion, inputs)).every((state) => state === "ok");
  return filled && suggestion.confirmations.every((c) => ticked.has(c.id)) && canApplyGenerated(suggestion, sources);
}

export const showsSources = (suggestion) => suggestion?.grounding === "generated";

export const generatePhase = ({ generating, variant, problem }) => (generating ? "generating" : variant ? "result" : problem ? "problem" : "form");

/** Element id that should take focus when the generate dialog moves between phases (null: leave it). */
export function focusIdFor(previous, phase, action) {
  if (previous === phase && phase === "form") return null;
  if (phase === "generating") return "generate-cancel";
  if (phase === "result") return "generate-use";
  if (phase === "problem") return action === "edit_facts" ? "fact-1" : "generate-submit";
  return previous === "result" ? "fact-1" : "generate-submit";
}

/** Confirmations ticked when the apply dialog opens: always none; the user ticks each one (never seeded from the suggestion). */
export const initialTicked = () => new Set();
