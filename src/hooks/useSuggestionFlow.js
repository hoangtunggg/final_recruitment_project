// Apply flow of one suggestion on the draft: validate, (dialog when inputs/confirmations are needed), apply in memory.
// Nothing here saves the CV. A stale or invalid suggestion changes nothing and only produces a notice.
// `origin` ({kind: "review"|"section"|"generated", ...}) says where the suggestion came from; the notice keeps it so a stale
// result offers the right next step. `sources` (generated suggestions) wait with the pending suggestion for the dialog.
import { useCallback, useState } from "react";
import { isStaleCode, needsDialog, runSuggestion } from "../utils/resume-studio/apply-flow";

/**
 * @param {{applyToDraft: Function, markApplied: Function, contractOk: boolean}} options
 * @returns {{pending, pendingSources, pendingOrigin, notice, request(suggestion, {origin, sources}?), confirm(inputs, confirmedIds), cancel(), clearNotice()}}
 *  notice = {type: "applied", origin} | {type: "stale"|"error", code, origin}
 */
export default function useSuggestionFlow({ applyToDraft, markApplied, contractOk }) {
  const [pendingState, setPendingState] = useState(null);
  const [notice, setNotice] = useState(null);

  const run = useCallback(
    (suggestion, inputs, confirmedIds, origin) => {
      try {
        applyToDraft((content) => runSuggestion(content, suggestion, inputs, confirmedIds), suggestion.conflict_key);
        markApplied(suggestion.conflict_key);
        setNotice({ type: "applied", origin });
      } catch (error) {
        const code = error?.code ?? "invalid_result";
        setNotice({ type: isStaleCode(code) ? "stale" : "error", code, origin });
      }
      setPendingState(null);
    },
    [applyToDraft, markApplied]
  );

  const request = useCallback(
    (suggestion, { origin = { kind: "review" }, sources = [] } = {}) => {
      if (!contractOk || !suggestion) return;
      setNotice(null);
      if (needsDialog(suggestion)) setPendingState({ suggestion, origin, sources });
      else run(suggestion, {}, [], origin);
    },
    [contractOk, run]
  );

  return {
    pending: pendingState?.suggestion ?? null,
    pendingSources: pendingState?.sources ?? [],
    pendingOrigin: pendingState?.origin ?? null,
    notice,
    request,
    confirm: (inputs, confirmedIds) => pendingState && run(pendingState.suggestion, inputs, confirmedIds, pendingState.origin),
    cancel: () => setPendingState(null),
    clearNotice: () => setNotice(null),
  };
}
