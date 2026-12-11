// Review + single-bullet rewrite of the SAVED revision of a document. Answers that arrive after the screen moved
// to another document or revision are dropped. Tracks which suggestions were applied since the review so the UI can
// disable same-`conflict_key` patches and show "needs re-check" (a new review result clears both; undoing an apply
// releases its key again).
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { latestRoute, reviewFreshness, runWithJd, visibleError } from "../utils/resume-studio/jd-model";
import { normalizeReview } from "../services/studio-review-shape";
import { applyKey, createStaleGuard, emptyApplied, isKeyDisabled, releaseKey, scopeOf } from "./studio-guards";
import useStudioKeys from "./useStudioKeys";

const NO_JD = { key: "none", body: {}, latest: null, prepare: null };

/**
 * `jd` comes from useStudioJob: {key (jdSelectionKey), body (jdRequestBody), latest ({jobId}|{jdHash}|null), prepare (async|null)}.
 * With `latest` the JD route is read (GET /cv-studio/documents/:id/reviews/latest); without it the phase-07 route.
 * @param {{documentId?: string, revision: number|null, uiLanguage: "vi"|"en", enabled?: boolean, jd?: object}} options
 * @returns {{
 *  review: {reviewId, documentRevision, result, degraded, documentStale, jdStatus, jdHash, jobId}|null, reviewStatus: "none"|"stale"|"fresh", running, reviewError, runReview(): Promise<object|null>,
 *  rewriting, rewriteError, rewrite(target): Promise<object|null>,
 *  appliedConflictKeys: Set<string>, markApplied(conflictKey?), unmarkApplied(conflictKey?), needsRecheck, isConflictDisabled(conflictKey)
 * }}
 */
export default function useStudioReview({ documentId, revision, uiLanguage, enabled = true, jd = NO_JD, onJdError }) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const guard = useRef(createStaleGuard());
  // Applied suggestions belong to one document revision: a different scope reads as "nothing applied".
  const scope = scopeOf(documentId, revision);
  const [appliedState, setApplied] = useState(() => emptyApplied(scope));
  const applied = appliedState.scope === scope ? appliedState : emptyApplied(scope);

  useEffect(() => {
    guard.current.setCurrent(documentId ?? null, revision, jd.key);
  }, [documentId, revision, jd.key]);

  const key = studioKeys.review(documentId, uiLanguage, jd.key);
  const latest = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) =>
      normalizeReview(
        latestRoute(jd) === "jd"
          ? await studioService.getLatestJdReview(documentId, { ...jd.latest, uiLanguage }, signal)
          : await studioService.getLatestReview(documentId, { uiLanguage }, signal)
      ),
    enabled: Boolean(documentId) && enabled,
    // JD freshness is re-checked server side on every read.
    ...(latestRoute(jd) === "jd" ? { staleTime: 0, refetchOnWindowFocus: true } : {}),
    retry: (count, error) => (error?.status ?? 500) >= 500 && count < 1,
  });

  // A 404 cv_studio_jd_disabled from the JD latest GET or either POST turns JD off (useStudioJob.markServerOff).
  useEffect(() => {
    if (latest.error) onJdError?.(latest.error);
  }, [latest.error, onJdError]);

  const runMutation = useMutation({
    retry: false,
    onError: (error) => onJdError?.(error),
    mutationFn: async () => {
      const ticket = guard.current.ticket();
      const language = uiLanguage; // the answer is cached under the language it was requested with
      const call = () => studioService.reviewDocument(ticket.id, { revision: ticket.revision, uiLanguage: language }, jd.body);
      const raw = await (jd.prepare ? runWithJd({ call, prepare: jd.prepare }) : call());
      return { ticket, language, result: normalizeReview(raw) };
    },
    onSuccess: ({ ticket, language, result }) => {
      if (!guard.current.isCurrent(ticket)) return;
      queryClient.setQueryData(studioKeys.review(ticket.id, language, ticket.jdKey), result);
      setApplied(emptyApplied(scopeOf(ticket.id, ticket.revision)));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() }),
  });

  const rewriteMutation = useMutation({
    retry: false,
    onError: (error) => onJdError?.(error),
    mutationFn: async (target) => {
      const ticket = guard.current.ticket();
      const call = () => studioService.rewriteBullet(ticket.id, { revision: ticket.revision, target, uiLanguage }, jd.body);
      const result = await (jd.prepare ? runWithJd({ call, prepare: jd.prepare }) : call());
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
  const { docFresh, jdFresh } = reviewFreshness(review, revision);
  const reviewStatus = !review ? "none" : docFresh && jdFresh ? "fresh" : "stale";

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
    docFresh,
    jdFresh,
    isLoading: latest.isLoading,
    running: runMutation.isPending,
    reviewError: visibleError(runMutation.error),
    latestError: latest.error ?? null,
    runReview,
    rewriting: rewriteMutation.isPending,
    rewriteError: visibleError(rewriteMutation.error),
    rewrite,
    appliedConflictKeys: applied.keys,
    markApplied,
    unmarkApplied,
    needsRecheck: applied.count > 0,
    isConflictDisabled: (conflictKey) => isKeyDisabled(applied, conflictKey),
  };
}
