// Apply flow of one suggestion on the draft: validate, (dialog when inputs/confirmations are needed), apply in memory.
// Nothing here saves the CV. A stale or invalid suggestion changes nothing and only produces a notice.
import { useCallback, useState } from "react";
import { isStaleCode, needsDialog, runSuggestion } from "../utils/resume-studio/apply-flow";

/**
 * @param {{applyToDraft: Function, markApplied: Function, contractOk: boolean}} options
 * @returns {{pending, notice, request(suggestion), confirm(inputs, confirmedIds), cancel(), clearNotice()}}
 *  notice = {type: "applied"} | {type: "stale"|"error", code}
 */
export default function useSuggestionFlow({ applyToDraft, markApplied, contractOk }) {
  const [pending, setPending] = useState(null);
  const [notice, setNotice] = useState(null);

  const run = useCallback(
    (suggestion, inputs, confirmedIds) => {
      try {
        applyToDraft((content) => runSuggestion(content, suggestion, inputs, confirmedIds), suggestion.conflict_key);
        markApplied(suggestion.conflict_key);
        setNotice({ type: "applied" });
      } catch (error) {
        const code = error?.code ?? "invalid_result";
        setNotice({ type: isStaleCode(code) ? "stale" : "error", code });
      }
      setPending(null);
    },
    [applyToDraft, markApplied]
  );

  const request = useCallback(
    (suggestion) => {
      if (!contractOk || !suggestion) return;
      setNotice(null);
      if (needsDialog(suggestion)) setPending(suggestion);
      else run(suggestion, {}, []);
    },
    [contractOk, run]
  );

  return {
    pending,
    notice,
    request,
    confirm: (inputs, confirmedIds) => pending && run(pending, inputs, confirmedIds),
    cancel: () => setPending(null),
    clearNotice: () => setNotice(null),
  };
}
