// Parse a CV file (one AI call, counts against the daily quota, never retried) and create the document once confirmed.
import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { attachParseAbort, isParseAbort, runParse } from "../utils/resume-studio/parse-abort";
import useStudioKeys from "./useStudioKeys";

export default function useStudioParse() {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const refreshQuota = () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() });
  // Leaving the screen aborts the running parse, so the server stops reading (OCR holds the only worker).
  const abortRef = useRef(null);
  useEffect(() => attachParseAbort(abortRef), []); // made inside the effect: StrictMode runs effect, cleanup, effect
  const parse = useMutation({
    retry: false,
    mutationFn: (file) => runParse(abortRef.current, studioService.parseResume, file),
    onSettled: refreshQuota,
  });
  const cancelParse = () => {
    abortRef.current.cancel();
    parse.reset(); // back to the picker; the aborted request is not an error
  };
  const create = useMutation({
    retry: false,
    mutationFn: (input) => studioService.createDocument(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: studioKeys.documents() }),
  });
  return {
    parseFile: parse.mutateAsync,
    parsing: parse.isPending,
    cancelParse,
    parseError: isParseAbort(parse.error) ? null : parse.error,
    resetParse: parse.reset,
    createDocument: create.mutateAsync,
    creating: create.isPending,
    createError: create.error,
    resetCreate: create.reset,
  };
}
