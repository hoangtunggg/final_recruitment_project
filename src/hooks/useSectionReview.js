// "Kiểm tra mục này": review of one section of the SAVED revision, never a score. Results live in the per-user query
// cache under their own key prefix and only a click on the button writes them (no automatic request, no effect calls run).
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { describeStudioError, isSectionReviewDisabled } from "../services/studio-errors";
import { refreshQuota } from "../services/studio-query-keys";
import { createRunSlot } from "../utils/resume-studio/generate-flow";
import { SECTION_NAMES, normalizeSectionReview, sectionScopeKey } from "../utils/resume-studio/section-review-model";
import { canStartSection, sectionStorePlan } from "../utils/resume-studio/section-tools-model";
import { createStaleGuard } from "./studio-guards";
import useStudioKeys from "./useStudioKeys";

/**
 * @param {{documentId?: string, revision: number|null, uiLanguage: "vi"|"en", enabled?: boolean}} options
 * @returns {{resultFor(section), errorFor(section), runningSection: string|null, run(section): Promise<object|null>, serverOff: boolean}}
 */
export default function useSectionReview({ documentId, revision, uiLanguage, enabled = true }) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const guard = useRef(createStaleGuard());
  const slot = useRef(createRunSlot());
  const [runningSection, setRunningSection] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverOff, setServerOff] = useState(false);

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
    setErrors({});
    const mine = slot.current;
    return () => {
      // another document / revision / language, or leaving the page: stop the call and free the button
      if (mine.abort()) setRunningSection(null);
    };
  }, [documentId, revision, uiLanguage]);

  const queries = useQueries({
    queries: SECTION_NAMES.map((section) => ({
      queryKey: studioKeys.sectionReview(documentId, uiLanguage, sectionScopeKey(section)),
      enabled: false, // data only comes from setQueryData after a click (never fetched by itself)
      staleTime: Infinity,
      queryFn: () => null,
    })),
  });

  const run = useCallback(
    async (section) => {
      if (!canStartSection({ enabled, documentId, revision, busy: slot.current.active })) return null;
      const scopeKey = sectionScopeKey(section);
      const ticket = guard.current.ticket();
      const language = uiLanguage;
      const job = slot.current.begin();
      setRunningSection(section);
      setErrors((prev) => ({ ...prev, [section]: null }));
      try {
        const raw = await studioService.reviewSection(ticket.id, { revision: ticket.revision, uiLanguage: language, section }, job.signal);
        const result = normalizeSectionReview(raw, scopeKey);
        if (!job.live(guard.current.isCurrent(ticket))) return null; // aborted, or another document / revision is on screen: dropped
        const plan = sectionStorePlan({ ticket, language, section });
        queryClient.setQueryData(studioKeys.sectionReview(plan.id, plan.language, plan.scopeKey), result);
        return result;
      } catch (error) {
        if (isSectionReviewDisabled(error)) setServerOff(true);
        if (job.live(guard.current.isCurrent(ticket))) setErrors((prev) => ({ ...prev, [section]: describeStudioError(error) }));
        return null;
      } finally {
        if (job.end()) setRunningSection(null);
        refreshQuota(queryClient, studioKeys);
      }
    },
    [enabled, documentId, revision, uiLanguage, queryClient, studioKeys]
  );

  return {
    resultFor: (section) => queries[SECTION_NAMES.indexOf(section)]?.data ?? null,
    errorFor: (section) => errors[section] ?? null,
    runningSection,
    run,
    serverOff,
  };
}
