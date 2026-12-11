// "Gợi ý bullet" / "Gợi ý summary": one abortable call. The user's facts and the generated text stay in this hook's
// memory only: a plain async call (no mutation cache, no cache entry), nothing is stored, logged or put in a URL.
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { describeStudioError, isGenerateDisabled } from "../services/studio-errors";
import { refreshQuota } from "../services/studio-query-keys";
import { readGenerateResult } from "../utils/resume-studio/generate-result";
import { createStaleGuard } from "./studio-guards";
import useStudioKeys from "./useStudioKeys";

/**
 * @param {{documentId?: string, revision: number|null, uiLanguage: "vi"|"en"}} options
 * @returns {{generate({task, target, facts}): Promise<object|null>, generating, error, outcome, discard(), cancel(), serverOff}}
 *  outcome = {status, reasonCode, variant, sources} (see readGenerateResult)
 */
export default function useStudioGenerate({ documentId, revision, uiLanguage }) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const guard = useRef(createStaleGuard());
  const controller = useRef(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState(null);
  const [outcome, setOutcome] = useState(null);
  const [serverOff, setServerOff] = useState(false);

  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setGenerating(false);
  }, []);

  const discard = useCallback(() => {
    setOutcome(null);
    setError(null);
  }, []);

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
    setOutcome(null);
    setError(null);
  }, [documentId, revision]);

  useEffect(() => () => controller.current?.abort(), []);

  const generate = useCallback(
    async ({ task, target, facts }) => {
      if (!documentId || revision == null) return null;
      controller.current?.abort();
      const mine = new AbortController();
      controller.current = mine;
      const ticket = { ...guard.current.ticket(), targetKey: JSON.stringify(target) };
      setGenerating(true);
      setError(null);
      setOutcome(null);
      const live = () => controller.current === mine && !mine.signal.aborted && guard.current.isCurrent(ticket);
      try {
        const data = await studioService.generateText(
          ticket.id,
          { revision: ticket.revision, task, target, facts, uiLanguage },
          mine.signal
        );
        if (!live() || data?.document_revision !== ticket.revision) return null; // stale: dropped
        const next = readGenerateResult(data, target);
        setOutcome(next);
        return next;
      } catch (e) {
        if (isGenerateDisabled(e)) setServerOff(true);
        if (live()) setError(describeStudioError(e));
        return null;
      } finally {
        if (controller.current === mine) {
          controller.current = null;
          setGenerating(false);
        }
        refreshQuota(queryClient, studioKeys);
      }
    },
    [documentId, revision, uiLanguage, queryClient, studioKeys]
  );

  return { generate, generating, error, outcome, discard, cancel, serverOff };
}
