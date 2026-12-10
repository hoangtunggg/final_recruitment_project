// "Practise from this review" on the interview setup page: reads capabilities + both consents for the `?reviewId=` of
// the URL and tells setup what to show / whether Continue is blocked. It never starts anything and never loads the review.
import { useCallback, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { handoffBlocking, handoffNoticeState } from "../utils/interview-handoff/handoff-setup";
import useHandoffConsent from "./useHandoffConsent";
import useStudioKeys from "./useStudioKeys";
import { useStudioCapabilities, useStudioConsent } from "./useStudioQueries";

/**
 * @param {{reviewId: string|null, removeParam: () => void}} options `reviewId` is already null when the flag is off;
 *   `removeParam` drops `reviewId` from the URL (replace, no history entry).
 */
export default function useInterviewHandoff({ reviewId, removeParam }) {
  const enabled = Boolean(reviewId);
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const [removed, setRemoved] = useState(false);
  const caps = useStudioCapabilities(enabled && !removed);
  const studio = useStudioConsent(enabled && !removed);
  const handoff = useHandoffConsent(enabled && !removed);

  const state = handoffNoticeState({
    reviewId,
    removed,
    loading: caps.isLoading || studio.isLoading || handoff.isLoading,
    failed: Boolean(caps.error || studio.error || handoff.error),
    capabilities: caps.data,
    studioConsent: studio.consent,
    handoffConsent: handoff.consent,
  });

  const remove = useCallback(() => {
    setRemoved(true);
    removeParam?.();
  }, [removeParam]);
  // consent() is a prefix of handoffConsent(): one call re-reads both.
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: studioKeys.consent() }), [queryClient, studioKeys]);

  return {
    state,
    blocking: handoffBlocking(state),
    reviewId: state === "ready" ? reviewId : null,
    consent: handoff.consent,
    grant: handoff.grant,
    revoke: handoff.revoke,
    granting: handoff.granting,
    revoking: handoff.revoking,
    error: handoff.mutationError,
    remove,
    refresh,
  };
}
