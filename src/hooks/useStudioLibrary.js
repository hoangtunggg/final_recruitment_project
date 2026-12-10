// The user's CV library (resume-service files) for the "choose from library" source. Read-only: the stored files are never modified.
import { useQuery } from "@tanstack/react-query";
import { resumeService } from "../services/resumeService";
import useStudioKeys from "./useStudioKeys";

export default function useStudioLibrary(enabled = true) {
  const keys = useStudioKeys();
  const query = useQuery({
    queryKey: keys.library(),
    queryFn: async () => {
      const response = await resumeService.getMyResumes();
      return response?.success ? response.data || [] : [];
    },
    enabled,
    staleTime: 30 * 1000,
  });
  return { resumes: query.data ?? [], isLoading: query.isLoading, error: query.error };
}
