// Review + single-bullet rewrite of the SAVED revision of a document. Answers that arrive after the screen moved
// to another document or revision are dropped. Tracks which suggestions were applied since the review so the UI can
// disable same-`conflict_key` patches and show "needs re-check" (a new review result clears both; undoing an apply
// releases its key again).
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { normalizeReview } from "../services/studio-review-shape";
import { applyKey, createStaleGuard, emptyApplied, isKeyDisabled, releaseKey, scopeOf } from "./studio-guards";
import useStudioKeys from "./useStudioKeys";

/**
 * @param {{documentId?: string, revision: number|null, uiLanguage: "vi"|"en", enabled?: boolean}} options
 * @returns {{
 *  review: {reviewId, documentRevision, result, degraded, documentStale, jdStatus}|null, reviewStatus: "none"|"stale"|"fresh", running, reviewError, runReview(): Promise<object|null>,
 *  rewriting, rewriteError, rewrite(target): Promise<object|null>,
 *  appliedConflictKeys: Set<string>, markApplied(conflictKey?), unmarkApplied(conflictKey?), needsRecheck, isConflictDisabled(conflictKey)
 * }}
 */
export default function useStudioReview({ documentId, revision, uiLanguage, enabled = true }) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const guard = useRef(createStaleGuard());
  // Applied suggestions belong to one document revision: a different scope reads as "nothing applied".
  const scope = scopeOf(documentId, revision);
  const [appliedState, setApplied] = useState(() => emptyApplied(scope));
  const applied = appliedState.scope === scope ? appliedState : emptyApplied(scope);

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision);
  }, [documentId, revision]);

  const key = studioKeys.review(documentId, uiLanguage);
  const latest = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => normalizeReview(await studioService.getLatestReview(documentId, { uiLanguage }, signal)),
    enabled: Boolean(documentId) && enabled,
    retry: (count, error) => (error?.status ?? 500) >= 500 && count < 1,
  });

  const runMutation = useMutation({
    retry: false,
    mutationFn: async () => {
      const ticket = guard.current.ticket();
      const language = uiLanguage; // the answer is cached under the language it was requested with
      const raw = await studioService.reviewDocument(ticket.id, { revision: ticket.revision, uiLanguage: language });
      return { ticket, language, result: normalizeReview(raw) };
    },
    onSuccess: ({ ticket, language, result }) => {
      if (!guard.current.isCurrent(ticket)) return;
      queryClient.setQueryData(studioKeys.review(ticket.id, language), result);
      setApplied(emptyApplied(scopeOf(ticket.id, ticket.revision)));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() }),
  });

  const rewriteMutation = useMutation({
    retry: false,
    mutationFn: async (target) => {
      const ticket = guard.current.ticket();
      const result = await studioService.rewriteBullet(ticket.id, { revision: ticket.revision, target, uiLanguage });
      return { ticket, result };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() }),
  });

  const runReview = useCallback(async () => {
    try {
      const { ticket, result } = await runMutation.mutateAsync();
      return guard.current.isCurrent(ticket) ? result : null;
    } catch {
      return null; // reviewError carries the reason
    }
  }, [runMutation]);

  const rewrite = useCallback(
    async (target) => {
      try {
        const { ticket, result } = await rewriteMutation.mutateAsync(target);
        return guard.current.isCurrent(ticket) ? result : null; // stale: dropped
      } catch {
        return null;
      }
    },
    [rewriteMutation]
  );

  const review = latest.data ?? null;
  const reviewStatus = !review ? "none" : review.documentStale || review.documentRevision !== revision ? "stale" : "fresh";

  const markApplied = useCallback(
    (conflictKey) => {
      setApplied((prev) => applyKey(prev, scope, conflictKey));
    },
    [scope]
  );

  /** Undo of an apply: its conflict_key can be applied again. */
  const unmarkApplied = useCallback(
    (conflictKey) => {
      setApplied((prev) => (prev.scope === scope ? releaseKey(prev, conflictKey) : prev));
    },
    [scope]
  );

  return {
    review,
    reviewStatus,
    isLoading: latest.isLoading,
    running: runMutation.isPending,
    reviewError: runMutation.error,
    runReview,
    rewriting: rewriteMutation.isPending,
    rewriteError: rewriteMutation.error,
    rewrite,
    appliedConflictKeys: applied.keys,
    markApplied,
    unmarkApplied,
    needsRecheck: applied.count > 0,
    isConflictDisabled: (conflictKey) => isKeyDisabled(applied, conflictKey),
  };
}
