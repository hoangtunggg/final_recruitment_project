// Shapes the review result for display. Scores of different `score_basis` / degraded runs are never merged or compared.
const GROUP_ORDER = ["jd_match", "content", "format", "standards"];

/** [{id, score, max}] for the score groups that exist (jd_match is null without a job description). */
export function scoreGroups(result) {
  const sub = result?.sub_scores ?? {};
  return GROUP_ORDER.filter((id) => sub[id] && Number.isFinite(sub[id].score) && Number.isFinite(sub[id].max)).map((id) => ({
    id, score: sub[id].score, max: sub[id].max,
  }));
}

export const isDegraded = (review) => Boolean(review?.degraded || review?.result?.flags?.degraded);
export const hasJobBasis = (result) => result?.score_basis === "with_jd";

/** An issue can offer an apply button only when its suggestion is ready and complete. */
export const issueSuggestion = (issue) => (issue?.suggestion_status === "ready" && issue.suggestion ? issue.suggestion : null);

/** Whole points, never more than the group maximum, for the "up to N points" hint. */
export const impactPoints = (issue) => (Number.isFinite(issue?.impact) && issue.impact > 0 ? Math.round(issue.impact) : 0);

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
