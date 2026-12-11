// Apply flow of one suggestion on the draft: validate, (dialog when inputs/confirmations are needed), apply in memory.
// Nothing here saves the CV. A stale or invalid suggestion changes nothing and only produces a notice.
// `origin` ({kind: "review"|"section"|"generated", ...}) says where the suggestion came from; the notice keeps it so a stale
// result offers the right next step. `sources` (generated suggestions) wait with the pending suggestion for the dialog.
import { useCallback, useState } from "react";
import { needsDialog, runSuggestion } from "../utils/resume-studio/apply-flow";
import { appliedNotice, failedNotice, pendingOf } from "../utils/resume-studio/apply-notice-model";

/**
 * @param {{applyToDraft: Function, markApplied: Function, contractOk: boolean}} options
 * @returns {{pending, pendingSources, pendingTokens, pendingPlanner, pendingOrigin, notice, request(suggestion, {origin, sources, tokens, planner}?), confirm(inputs, confirmedIds), cancel(), clearNotice()}}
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
        setNotice(appliedNotice(origin));
      } catch (error) {
        setNotice(failedNotice(error, origin));
      }
      setPendingState(null);
    },
    [applyToDraft, markApplied]
  );

  const request = useCallback(
    (suggestion, { origin = { kind: "review" }, sources = [], tokens = [], planner = null } = {}) => {
      if (!contractOk || !suggestion) return;
      setNotice(null);
      if (needsDialog(suggestion)) setPendingState({ suggestion, origin, sources, tokens, planner });
      else run(suggestion, {}, [], origin);
    },
    [contractOk, run]
  );

  const pending = pendingOf(pendingState);
  return {
    pending: pending.suggestion,
    pendingSources: pending.sources,
    pendingTokens: pending.tokens,
    pendingPlanner: pending.planner,
    pendingOrigin: pending.origin,
    notice,
    request,
    confirm: (inputs, confirmedIds) => pendingState && run(pendingState.suggestion, inputs, confirmedIds, pendingState.origin),
    cancel: () => setPendingState(null),
    clearNotice: () => setNotice(null),
  };
}
