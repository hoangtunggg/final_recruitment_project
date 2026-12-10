// Job-description source of the "check CV against a job" flow: the selection (none | job | pasted), the job's title for
// the banner, preparing a job's JD (POST /jd with 409 backoff) and analysing pasted text.
// Privacy: pasted text and jd_structured live in React state only (never in a URL, query key or storage); the pasted
// mutation keeps no variables (gcTime 0 + reset) and the selection is dropped on change and on unmount.
import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { jobService } from "../services/jobService";
import { isJdDisabled } from "../services/studio-errors";
import { studioService } from "../services/studioService";
import { jdRequestBody, jdSelectionKey, prepareWithBackoff } from "../utils/resume-studio/jd-model";
import useStudioKeys from "./useStudioKeys";

const NONE = { kind: "none" };
const initial = (jobId, available) => (jobId && available ? { kind: "job", jobId } : NONE);

/**
 * @param {{jobId: string|null, jdAvailable: boolean}} options `jdAvailable` = build flag + capabilities.features.job_check
 * @returns {{selection, select(kind: "none"|"job"), job, jdAvailable, jd: {key, body, latest, prepare}, prepareJob(signal?),
 *  analyzePasted(text): Promise<boolean>, analyzing, waiting: {attempt, ms}|null, error, clearError(), cancel()}}
 */
export default function useStudioJob({ jobId = null, jdAvailable = false }) {
  const studioKeys = useStudioKeys();
  const [serverOff, setServerOff] = useState(false);
  const available = jdAvailable && !serverOff;
  const [selection, setSelection] = useState(() => initial(jobId, available));
  const [waiting, setWaiting] = useState(null);
  const [error, setError] = useState(null);
  const controller = useRef(null);

  const cancel = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    setWaiting(null);
  }, []);

  useEffect(() => {
    cancel();
    setError(null);
    setSelection(initial(jobId, available));
    return cancel;
  }, [jobId, available, cancel]);

  const fail = useCallback((caught) => {
    if (caught?.name === "AbortError") return;
    if (isJdDisabled(caught)) setServerOff(true);
    setError(caught);
  }, []);

  const jobQuery = useQuery({
    queryKey: studioKeys.job(jobId),
    queryFn: async () => {
      const body = await jobService.getJobById(jobId);
      return body?.data ?? body ?? null;
    },
    enabled: Boolean(jobId) && available,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  const select = useCallback(
    (kind) => {
      cancel();
      setError(null);
      setSelection(kind === "job" && jobId && available ? { kind: "job", jobId } : NONE);
    },
    [available, cancel, jobId]
  );

  const prepareJob = useCallback(
    async (outer) => {
      cancel();
      const own = new AbortController();
      controller.current = own;
      const signal = outer ? AbortSignal.any([outer, own.signal]) : own.signal;
      try {
        return await prepareWithBackoff({
          request: (s) => studioService.prepareJd({ jobId }, s),
          signal,
          onWaiting: setWaiting,
        });
      } catch (caught) {
        fail(caught);
        throw caught;
      } finally {
        if (controller.current === own) controller.current = null;
        setWaiting(null);
      }
    },
    [cancel, fail, jobId]
  );

  const pasted = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: (jdText) => studioService.prepareJd({ jdText }),
  });

  const analyzePasted = useCallback(
    async (text) => {
      setError(null);
      try {
        const out = await pasted.mutateAsync(text);
        setSelection({ kind: "pasted", jdHash: out.jd_hash, jdStructured: out.jd_structured, degraded: Boolean(out.degraded) });
        return true;
      } catch (caught) {
        fail(caught);
        return false;
      } finally {
        pasted.reset(); // the variables hold the JD text
      }
    },
    [fail, pasted]
  );

  const key = jdSelectionKey(selection);
  const latest =
    selection.kind === "job" ? { jobId: selection.jobId } : selection.kind === "pasted" ? { jdHash: selection.jdHash } : null;

  return {
    selection,
    select,
    job: jobQuery.data ?? null,
    jdAvailable: available,
    jd: { key, body: jdRequestBody(selection), latest, prepare: selection.kind === "job" ? () => prepareJob() : null },
    prepareJob,
    analyzePasted,
    analyzing: pasted.isPending,
    waiting,
    error,
    clearError: () => setError(null),
    cancel,
  };
}
