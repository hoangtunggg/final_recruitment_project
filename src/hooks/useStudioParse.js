// Parse a CV file (one AI call, counts against the daily quota, never retried) and create the document once confirmed.
import { useEffect, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { studioService } from "../services/studioService";
import { createParseAbort } from "../utils/resume-studio/parse-abort";
import useStudioKeys from "./useStudioKeys";

export default function useStudioParse() {
  const queryClient = useQueryClient();
  const studioKeys = useStudioKeys();
  const refreshQuota = () => queryClient.invalidateQueries({ queryKey: studioKeys.quota() });
  // Leaving the screen aborts the running parse, so the server stops reading (OCR holds the only worker).
  const abortRef = useRef(null);
  if (abortRef.current === null) abortRef.current = createParseAbort();
  useEffect(() => {
    const abort = abortRef.current;
    return () => abort.dispose();
  }, []);
  const parse = useMutation({
    retry: false,
    mutationFn: async (file) => {
      const signal = abortRef.current.next();
      try {
        return await studioService.parseResume(file, signal);
      } finally {
        abortRef.current.settle(signal);
      }
    },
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
