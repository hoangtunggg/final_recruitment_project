// What the screen does around applySuggestion: contract gate, "needs a dialog?", validation first, error classes.
import { ApplySuggestionError, applySuggestion } from "./apply-suggestion.js";
import { replaceTokens } from "./text-rules.js";
import { SUPPORTED_CONTRACT_VERSION } from "./validate-resume.js";
import { validateSuggestion } from "./validate-suggestion.js";

/** The UI applies suggestions only for contract 1.0; anything else hides the apply buttons. */
export const isContractSupported = (version) => version === SUPPORTED_CONTRACT_VERSION;

/** True only when the AI service reports `features.<name> === true` (review / rewrite are off until phases 04-05 ship). */
export const featureOn = (capabilities, name) => capabilities?.features?.[name] === true;

/** One click when nothing has to be typed or confirmed; otherwise the dialog is required. */
export const needsDialog = (s) =>
  s.needs_user_input || s.requires_confirmation || s.placeholders.length > 0 || s.confirmations.length > 0;

/** Errors meaning "the CV no longer matches what the review saw": nothing changed, offer a new review. */
export const STALE_CODES = new Set([
  "stale_precondition", "stale_original", "target_not_found", "stale_anchor", "ambiguous_target", "already_set", "duplicate_value", "duplicate_id",
]);
export const isStaleCode = (code) => STALE_CODES.has(code);

/**
 * Validates then applies one suggestion to resume content. Returns the new content or throws ApplySuggestionError
 * (code "invalid_suggestion" when the suggestion itself is malformed). Never mutates `content`.
 */
export function runSuggestion(content, suggestion, inputs = {}, confirmedIds = []) {
  if (validateSuggestion(suggestion) !== null) throw new ApplySuggestionError("invalid_suggestion");
  return applySuggestion(content, suggestion, inputs, confirmedIds);
}

/** Text shown as "after": the suggestion value (string, or the text of a new entry) with the typed inputs filled in. */
export function previewAfter(suggestion, inputs = {}) {
  const { value } = suggestion;
  const raw = typeof value === "string" ? value : typeof value?.text === "string" ? value.text : null;
  if (raw === null) return null;
  const tokens = new Map(suggestion.placeholders.map((p) => [p.token, inputs[p.key] ?? p.token]));
  return replaceTokens(raw, tokens, "text");
}
