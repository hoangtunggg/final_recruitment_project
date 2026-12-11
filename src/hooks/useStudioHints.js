// "Gợi ý cách viết": hints for the SAVED revision. Click only: no effect, focus, tab or save starts a request. One flight at a time,
// aborted when the document or revision changes or the page closes. The answer lives in this component's state only (no cache,
// no storage, no URL): it is not quota-bound and holds no CV text.
import { useCallback, useEffect, useRef, useState } from "react";
import { studioService } from "../services/studioService";
import { describeStudioError, isHintsDisabled } from "../services/studio-errors";
import { HINTS_REVISION_CHANGED, canStartHints, hintsAnswerAction, normalizeHints } from "../utils/resume-studio/hints-model";
import { createRunSlot } from "../utils/resume-studio/run-slot";
import { createStaleGuard } from "./studio-guards";

/**
 * @param {{documentId?: string, revision: number|null, savedResume: object|undefined, enabled: boolean}} options
 *  `enabled` = the entry's `enabled` (flag, capabilities, consent, contract, saved, not running).
 * @returns {{result, error, running, serverOff, run(): Promise<object|null>}}
 */
export default function useStudioHints({ documentId, revision, savedResume, enabled }) {
  const guard = useRef(createStaleGuard());
  const slot = useRef(createRunSlot());
  const saved = useRef(savedResume);
  const [state, setState] = useState({ documentId: null, result: null, error: null });
  // {result, error} of one document: the previous document's answer never carries over
  const put = useCallback((id, patch) => setState((prev) => ({ documentId: id, result: prev.documentId === id ? prev.result : null, error: null, ...patch })), []);
  const [running, setRunning] = useState(false);
  const [serverOff, setServerOff] = useState(false);
  saved.current = savedResume;

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
    const mine = slot.current;
    return () => {
      // another document / revision, or leaving the page: stop the call and free the button
      if (mine.abort()) setRunning(false);
    };
  }, [documentId, revision]);
  useEffect(() => () => slot.current.dispose(), []);

  const run = useCallback(async () => {
    if (!canStartHints({ enabled, documentId, revision, busy: slot.current.active })) return null;
    const ticket = guard.current.ticket();
    const base = saved.current;
    const job = slot.current.begin();
    setRunning(true);
    put(ticket.id, { error: null });
    try {
      const raw = await studioService.hints(ticket.id, { revision: ticket.revision }, job.signal);
      const action = hintsAnswerAction({ live: job.live(guard.current.isCurrent(ticket)), revision: ticket.revision, answerRevision: raw?.document_revision });
      if (action === "drop") return null;
      if (action === "changed") {
        put(ticket.id, { error: HINTS_REVISION_CHANGED });
        return null;
      }
      const result = normalizeHints(raw, base);
      put(ticket.id, { result, error: null });
      return result;
    } catch (error) {
      if (isHintsDisabled(error)) setServerOff(true);
      if (job.live(guard.current.isCurrent(ticket))) put(ticket.id, { error: describeStudioError(error) });
      return null;
    } finally {
      if (job.end()) setRunning(false);
    }
  }, [enabled, documentId, revision, put]);

  // an answer belongs to its document: another document on screen shows nothing
  const own = state.documentId === (documentId ?? null) ? state : { result: null, error: null };
  return { result: own.result, error: own.error, running, serverOff, run };
}
