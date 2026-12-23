/**
 * Pure helpers behind the employer ranking list: turn the scorer output (POST /matches/jobs/:id/ranking) into what the screen
 * shows. The scorer returns English system texts and evidence cut at a fixed width, so nothing of it is printed as is.
 */

/** The scorer cuts evidence this many characters before and after the skill it found. */
const EVIDENCE_MARGIN = 60;
const WORD = "[\\p{L}\\p{N}_]";
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Where the skill sits in the evidence: the hit at the cut margin when there is one, else the first whole-word hit. */
function findSkill(evidence, skill) {
  const pattern = new RegExp(`(?<!${WORD})${escapeRegExp(skill)}(?!${WORD})`, "giu");
  const hits = [...evidence.matchAll(pattern)].map((hit) => ({ start: hit.index, end: hit.index + hit[0].length }));
  // No hit = the scorer matched another spelling ("NodeJS" for "Node.js"): that word starts at the margin.
  const fallback = Math.min(EVIDENCE_MARGIN, Math.max(evidence.length - 1, 0));
  return hits.find((hit) => hit.start === EVIDENCE_MARGIN) || hits[0] || { start: fallback, end: fallback };
}

/** The one CV line that names the skill, without the half words the scorer leaves at both ends of its cut. */
export function evidenceLine(evidence, skill) {
  const text = String(evidence || "");
  if (!text.trim()) return "";
  const { start, end } = findSkill(text, String(skill || ""));
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  const nextBreak = text.indexOf("\n", end);
  const lineEnd = nextBreak === -1 ? text.length : nextBreak;
  let before = text.slice(lineStart, start);
  let after = text.slice(end, lineEnd);
  if (lineStart === 0 && start === EVIDENCE_MARGIN) before = `…${before.replace(/^\S*\s*/, "")}`;
  if (nextBreak === -1 && text.length - end === EVIDENCE_MARGIN) after = `${after.replace(/[\s,;:]*\S*$/, "")}…`;
  return (before + text.slice(start, end) + after).trim();
}

/** Splits the job's skills by what the CV shows; required skills come first in both lists. */
export function summarizeSkills(result) {
  const skills = [
    ...(result?.required || []).map((item) => ({ ...item, required: true })),
    ...(result?.preferred || []),
    ...(result?.unspecified || []),
  ].map((item) => ({
    name: item.requirement,
    required: Boolean(item.required),
    status: item.status,
    line: evidenceLine(item.evidence, item.requirement),
  }));
  return {
    total: skills.length,
    found: skills.filter((skill) => skill.status === "matched"),
    partial: skills.filter((skill) => skill.status === "partial" || skill.status === "contradicted"),
    missing: skills.filter((skill) => !["matched", "partial", "contradicted"].includes(skill.status)),
  };
}

/**
 * Years of experience the job asks for, null when it states none. The scorer's own reading of the CV (`statedYears`) is left out on
 * purpose: it reads "0,5 năm" as 5 years. The screen shows what the applicant declared in the application instead.
 */
export const requiredYears = (result) => (Number.isFinite(result?.experience?.requiredYears) ? result.experience.requiredYears : null);

/** True when the job text names no required skill: scores then differ little between applicants, whatever their CV. */
export const lacksRequiredSkills = (rows) => {
  const scored = rows.filter((row) => row.result);
  return scored.length > 0 && scored.every((row) => !row.result.required?.length);
};

/** i18n key (employer:ranking.rowError.*) for the English reason a CV was not scored. */
export function rowErrorKey(message) {
  const text = String(message || "").toLowerCase();
  if (/unreadable|malformed|exceeds/.test(text)) return "unreadable";
  if (/busy|queue|wait limit/.test(text)) return "busy";
  if (/not found|cv unavailable/.test(text)) return "missing";
  return "generic";
}

/** i18n key (employer:ranking.error.*) for a failed ranking request. */
export function requestErrorKey(error) {
  const status = error?.response?.status;
  if (status === 429) return "busy";
  if (status === 503) return "unavailable";
  if (status === 404) return "notFound";
  return "generic";
}

/**
 * Joins ranking rows with the applications already on the page, so status changes show at once. Withdrawn applications are left
 * out; CVs that could not be scored go last and get no rank.
 * Order: whole-point score, then number of the job's skills found in the CV. Fractions of a point carry no information, so they never
 * decide a rank: applicants equal on both share it (1, 1, 3).
 */
export function buildRankingRows(apiRows, applicants) {
  const byId = new Map((applicants || []).map((applicant) => [applicant.id, applicant]));
  const rows = (apiRows || [])
    .map((row) => ({
      id: row.applicationId,
      name: row.applicantName,
      applicant: byId.get(row.applicationId) || null,
      result: row.data || null,
      score: row.data ? Math.round(row.data.overallScore) : null,
      skills: summarizeSkills(row.data),
      errorKey: row.data ? null : rowErrorKey(row.error),
    }))
    .filter((row) => row.applicant?.status !== "withdrawn");
  const compare = (a, b) => b.score - a.score || b.skills.found.length - a.skills.found.length;
  const scored = rows.filter((row) => row.result).sort(compare);
  const ranked = scored.map((row) => ({ ...row, rank: scored.findIndex((other) => compare(other, row) === 0) + 1 }));
  return [...ranked, ...rows.filter((row) => !row.result)];
}
