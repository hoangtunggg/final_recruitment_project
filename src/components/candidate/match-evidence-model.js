/**
 * Pure helpers behind the candidate's fit result (POST /matches/jobs/:id/resumes/:id). The scorer returns English system texts,
 * so the screen builds its own wording from the statuses. Skills are grouped by summarizeSkills, shared with the employer ranking.
 */

/** The scorer sets `reason` when it finds nothing to compare in the job fields it reads. That is not a gap in the CV, nor proof the job asks nothing. */
const notCompared = (fact) => fact.status === "unverified" && Boolean(fact.reason);

/** Evidence is cut at a fixed width: drops the half words at both ends and marks the cut. */
export function quoteText(evidence) {
  const text = String(evidence || "").replace(/\s+/g, " ").trim();
  const words = text.split(" ");
  return words.length > 2 ? `…${words.slice(1, -1).join(" ")}…` : text;
}

/**
 * Experience, seniority and education as rows { id, key, values, quote }; `key` is under candidate:match.facts.
 * Years are never called enough or too few: the scorer reads "0,5 năm" as 5 years, so the CV line is quoted instead.
 */
export function factRows(result) {
  const { experience, seniority, education } = result || {};
  const rows = [];
  if (experience) {
    const quote = quoteText(experience.evidence);
    const key = notCompared(experience) ? "yearsNotStated" : quote ? "yearsQuoted" : "yearsMissing";
    rows.push({ id: "experience", key, values: { years: experience.requiredYears }, quote });
  }
  if (seniority) {
    const key = notCompared(seniority) ? "notCompared"
      : { matched: "levelMatched", partial: "levelPartial" }[seniority.status] || "levelMissing";
    rows.push({ id: "seniority", key, values: {}, quote: quoteText(seniority.evidence) });
  }
  if (education) {
    // The scorer looks for the whole requirement text word for word, so "missing" only means it could not compare.
    const key = notCompared(education) ? "notCompared" : education.status === "matched" ? "educationMatched" : "educationMissing";
    rows.push({ id: "education", key, values: { requirement: education.requirement }, quote: quoteText(education.evidence) });
  }
  return rows;
}
