// Small React Query hooks of CV Studio: capabilities, consent, document list, daily quota.
// Mutations never retry: parse / review / rewrite cost quota and a repeat could double-spend it.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { CV_STUDIO_NOTICE_VERSION } from "../utils/resume-studio/consent-notice";
import useStudioKeys from "./useStudioKeys";

const noRetryOnClientError = (count, error) => (error?.status ?? 500) >= 500 && count < 1;

/** Formats / size limits / review_version from the AI service. */
export function useStudioCapabilities(enabled = true) {
  const studioKeys = useStudioKeys();
  return useQuery({
    queryKey: studioKeys.capabilities(),
    queryFn: ({ signal }) => studioService.getCapabilities(signal),
    enabled,
    staleTime: 60 * 1000,
    retry: noRetryOnClientError,
  });
}

/** {consent: {granted, notice_version, granted_at}|undefined, grant(), revoke(), ...} */
export function useStudioConsent(enabled = true) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.consent(),
    queryFn: ({ signal }) => studioService.getConsent(signal),
    enabled,
    retry: noRetryOnClientError,
  });
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: studioKeys.consent() });
  const grant = useMutation({
    // Always the version of the text this screen shows (CV_STUDIO_NOTICE_VERSION), never the server's current one.
    mutationFn: () => studioService.grantConsent(CV_STUDIO_NOTICE_VERSION),
    retry: false,
    onSuccess,
    onError: onSuccess, // 409 notice_version_outdated: read the server's current notice again
  });
  const revoke = useMutation({
    mutationFn: () => studioService.revokeConsent(),
    retry: false,
    onSuccess,
  });
  return {
    consent: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    grant: grant.mutateAsync,
    revoke: revoke.mutateAsync,
    granting: grant.isPending,
    revoking: revoke.isPending,
    mutationError: grant.error || revoke.error || null,
  };
}

/** The user's CV Studio documents (no content). `deleteOne` / `deleteAll` refresh the list. */
export function useStudioDocuments(enabled = true) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.documents(),
    queryFn: ({ signal }) => studioService.listDocuments(signal),
    enabled,
    staleTime: 30 * 1000,
    retry: noRetryOnClientError,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: studioKeys.documents() });
  const deleteOne = useMutation({
    mutationFn: (documentId) => studioService.deleteDocument(documentId),
    retry: false,
    onSuccess: (_data, documentId) => {
      queryClient.removeQueries({ queryKey: studioKeys.document(documentId) });
      refresh();
    },
  });
  const deleteAll = useMutation({
    mutationFn: () => studioService.deleteAllDocuments(),
    retry: false,
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: studioKeys.anyDocument() });
      refresh();
    },
  });
  return {
    documents: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
    deleteOne: deleteOne.mutateAsync,
    deleteAll: deleteAll.mutateAsync,
    deleting: deleteOne.isPending || deleteAll.isPending,
    deleteError: deleteOne.error || deleteAll.error || null,
  };
}

/** {limit, used, remaining}; call `refresh()` after a parse / review / rewrite attempt. */
export function useStudioQuota(enabled = true) {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.quota(),
    queryFn: ({ signal }) => studioService.getQuota(signal),
    enabled,
    staleTime: 0,
    retry: noRetryOnClientError,
  });
  return {
    quota: query.data,
    isLoading: query.isLoading,
    error: query.error,
    refresh: () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() }),
  };
}
