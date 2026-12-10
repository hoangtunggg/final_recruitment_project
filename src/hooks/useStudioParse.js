// Parse a CV file (one AI call, counts against the daily quota, never retried) and create the document once confirmed.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import useStudioKeys from "./useStudioKeys";

export default function useStudioParse() {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const refreshQuota = () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() });
  const parse = useMutation({
    retry: false,
    mutationFn: (file) => studioService.parseResume(file),
    onSettled: refreshQuota,
  });
  const create = useMutation({
    retry: false,
    mutationFn: (input) => studioService.createDocument(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studioKeys.documents() }),
  });
  return {
    parseFile: parse.mutateAsync,
    parsing: parse.isPending,
    parseError: parse.error,
    resetParse: parse.reset,
    createDocument: create.mutateAsync,
    creating: create.isPending,
    createError: create.error,
    resetCreate: create.reset,
  };
}
