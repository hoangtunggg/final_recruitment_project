// "Kiểm tra mục này": review of one section of the SAVED revision, never a score. Results live in the per-user query
// cache under their own key prefix and only a click on the button writes them (no automatic request, no effect calls run).
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { describeStudioError, isSectionReviewDisabled } from "../services/studio-errors";
import { refreshQuota } from "../services/studio-query-keys";
import { SECTION_NAMES, normalizeSectionReview, sectionScopeKey } from "../utils/resume-studio/section-review-model";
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
  const busy = useRef(false);
  const [runningSection, setRunningSection] = useState(null);
  const [errors, setErrors] = useState({});
  const [serverOff, setServerOff] = useState(false);

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
    setErrors({});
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
      if (!enabled || !documentId || revision == null || busy.current) return null;
      const scopeKey = sectionScopeKey(section);
      const ticket = guard.current.ticket();
      const language = uiLanguage;
      busy.current = true;
      setRunningSection(section);
      setErrors((prev) => ({ ...prev, [section]: null }));
      try {
        const raw = await studioService.reviewSection(ticket.id, { revision: ticket.revision, uiLanguage: language, section });
        const result = normalizeSectionReview(raw, scopeKey);
        if (!guard.current.isCurrent(ticket)) return null; // another document / revision is on screen: dropped
        queryClient.setQueryData(studioKeys.sectionReview(ticket.id, language, scopeKey), result);
        return result;
      } catch (error) {
        if (isSectionReviewDisabled(error)) setServerOff(true);
        if (guard.current.isCurrent(ticket)) setErrors((prev) => ({ ...prev, [section]: describeStudioError(error) }));
        return null;
      } finally {
        busy.current = false;
        setRunningSection(null);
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
