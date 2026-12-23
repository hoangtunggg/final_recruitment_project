// What the job page found when it compared the uploaded CV file with a job, for a CV Studio document made from that file.
// Only a reminder next to the editor: while it loads, fails, or the fit check is off, there is simply nothing to show.
import { useQuery } from "@tanstack/react-query";
import { matchService } from "../services/matchService";
import useStudioKeys from "./useStudioKeys";

const FIT_ENABLED = import.meta.env.VITE_CVJD_MATCHING_ENABLED === "true";

/** @param {{jobId: string|null, resumeId: string|null}} options `resumeId` = the uploaded CV the document was read from */
export default function useOriginalFit({ jobId, resumeId }) {
  const studioKeys = useStudioKeys();
  const query = useQuery({
    queryKey: studioKeys.originalFit(jobId, resumeId),
    queryFn: ({ signal }) => matchService.scoreResume(jobId, resumeId, signal),
    enabled: FIT_ENABLED && Boolean(jobId && resumeId),
    retry: false,
    staleTime: Infinity, // neither the uploaded file nor this visit's job changes while the page is open
  });
  return query.data ?? null;
}
