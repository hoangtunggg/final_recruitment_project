// Reads the review result for display. CV Studio shows suggestions only: the scores in the answer are not displayed.
export const isDegraded = (review) => Boolean(review?.degraded || review?.result?.flags?.degraded);
export const hasJobBasis = (result) => result?.score_basis === "with_jd";

/** An issue can offer an apply button only when its suggestion is ready and complete. */
export const issueSuggestion = (issue) => (issue?.suggestion_status === "ready" && issue.suggestion ? issue.suggestion : null);

const HTTP = new Set(["http:", "https:"]);
/** The URL when it is http(s) (normalised), else null: print view and links never emit other schemes. */
export function safeHttpUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    return HTTP.has(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
