// React Query keys of CV Studio. Every key is [STUDIO_KEY, <user id>, ...]: another user can never read these entries,
// and every identity change (login, register, Google sign-in, logout) also drops them all at once.
export const STUDIO_KEY = "cv-studio";

/** Key builders for one user (`null` before sign-in). */
export const studioKeysFor = (userId) => {
  const scope = [STUDIO_KEY, userId ?? "anonymous"];
  return {
    capabilities: () => [...scope, "capabilities"],
    consent: () => [...scope, "consent"],
    handoffConsent: () => [...scope, "consent", "interview_handoff"], // under consent(): one invalidation hits both
    quota: () => [...scope, "quota"],
    documents: () => [...scope, "documents"],
    anyDocument: () => [...scope, "document"],
    document: (id) => [...scope, "document", id],
    review: (id, uiLanguage, jdKey = "none") => [...scope, "review", id, uiLanguage, jdKey],
    // Section reviews live under their own prefix: the whole-CV "review" entries are never read or written by them.
    sectionReview: (id, uiLanguage, scopeKey) => [...scope, "section-review", id, uiLanguage, scopeKey],
    job: (jobId) => [...scope, "job", jobId],
    originalFit: (jobId, resumeId) => [...scope, "original-fit", jobId, resumeId],
    library: () => [...scope, "library"],
  };
};

/** Quota changed on the server (any AI call that may cost a unit). */
export const refreshQuota = (queryClient, keys) => queryClient.invalidateQueries({ queryKey: keys.quota() });

/**
 * Cancels in-flight CV Studio requests, removes every cached CV Studio result and clears the mutation cache (it holds
 * the parse response, i.e. a whole CV, for a few minutes). Called on every identity change.
 */
export function clearStudioQueries(queryClient) {
  const filter = { queryKey: [STUDIO_KEY] };
  queryClient.cancelQueries(filter);
  queryClient.removeQueries(filter);
  queryClient.getMutationCache().clear();
}
