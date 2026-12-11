// Consent for using a stored CV review in interviews (purpose interview_handoff). Own query key under the user's consent
// prefix. Grant sends the version of the text the screen shows; mutations never retry.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { INTERVIEW_HANDOFF_NOTICE_VERSION } from "../utils/resume-studio/consent-notice";
import { shouldRefreshHandoffConsent } from "../utils/interview-handoff/handoff-wiring";
import useStudioKeys from "./useStudioKeys";

/** {consent: {granted, notice_version}|{available:false}|undefined, grant(), revoke(), granting, revoking, mutationError, ...} */
export default function useHandoffConsent(enabled = true) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.handoffConsent(),
    queryFn: ({ signal }) => studioService.getHandoffConsent(signal),
    enabled,
    retry: (count, error) => (error?.status ?? 500) >= 500 && count < 1,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: studioKeys.handoffConsent() });
  const grant = useMutation({
    mutationFn: () => studioService.grantHandoffConsent(INTERVIEW_HANDOFF_NOTICE_VERSION),
    retry: false,
    onSuccess: () => shouldRefreshHandoffConsent("grant", "success") && refresh(),
    onError: () => shouldRefreshHandoffConsent("grant", "error") && refresh(), // 409 notice_version_outdated: read the current notice again
  });
  const revoke = useMutation({
    mutationFn: () => studioService.revokeHandoffConsent(),
    retry: false,
    onSuccess: () => shouldRefreshHandoffConsent("revoke", "success") && refresh(),
  });
  return {
    consent: query.data,
    isLoading: query.isLoading,
    error: query.error,
    grant: grant.mutateAsync,
    revoke: revoke.mutateAsync,
    granting: grant.isPending,
    revoking: revoke.isPending,
    mutationError: grant.error || revoke.error || null,
    revokeError: revoke.error || null,
  };
}
