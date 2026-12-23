import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import authApi from "../../services/authApi";
import { parseCandidateSkills } from "./candidate-dashboard-insights";
import { profilePayloadWithSkills } from "./candidate-skills-model";

const fetchProfile = async () => {
  const response = await authApi.getProfile();
  if (!response?.success) throw new Error("Profile unavailable");
  return response.data;
};

/**
 * Skills stored in the candidate profile. They are read from the profile API because /auth/me does not return them.
 * The query key carries the user id, so another account never sees them.
 */
const useCandidateSkills = (user) => {
  const queryClient = useQueryClient();
  const queryKey = ["candidate-skills", user?.id ?? null];

  const query = useQuery({
    queryKey,
    queryFn: async () => parseCandidateSkills((await fetchProfile()).skills, { lowerCase: false }),
    enabled: Boolean(user?.id),
    staleTime: 60 * 1000,
    retry: 1,
  });

  const save = useMutation({
    mutationFn: async (skills) => {
      // The PUT replaces the whole profile, so start from a fresh copy; when this read fails nothing is written.
      const profile = await fetchProfile();
      const response = await authApi.updateProfile(profilePayloadWithSkills(profile, skills));
      if (!response?.success) throw new Error("Skills not saved");
      return parseCandidateSkills(response.data.skills, { lowerCase: false });
    },
    onMutate: () => queryClient.cancelQueries({ queryKey }),
    onSuccess: (skills) => queryClient.setQueryData(queryKey, skills),
  });

  return {
    skills: query.data ?? [],
    loading: query.isLoading,
    loadFailed: query.isError && !query.data,
    reload: query.refetch,
    saving: save.isPending,
    saveFailed: save.isError,
    /** Resolves to true when the list was stored. */
    saveSkills: (skills) => save.mutateAsync(skills).then(() => true, () => false),
  };
};

export default useCandidateSkills;
