/**
 * Pure derivations for the candidate dashboard (no React, no translation):
 * profile skills, saved jobs resolved against live listings, skill-ranked recommendations, KPI counters.
 */
import { containsTerm, fold, jobFields } from "../../pages/public/home/job-search-matching.js";

/**
 * Profile `skills` may be an array, a JSON string or "a, b, c" -> trimmed list
 * (lowercase for matching; pass `{ lowerCase: false }` to keep the display casing).
 */
export const parseCandidateSkills = (skills, { lowerCase = true } = {}) => {
  if (!skills) return [];
  const clean = (list) =>
    list.map((item) => (lowerCase ? String(item).toLowerCase() : String(item)).trim()).filter(Boolean);
  if (Array.isArray(skills)) return clean(skills);
  try {
    const parsed = JSON.parse(skills);
    if (Array.isArray(parsed)) return clean(parsed);
    if (typeof parsed === "string") return clean(parsed.split(","));
  } catch {
    if (typeof skills === "string") return clean(skills.split(","));
  }
  return [];
};

/** Saved bookmarks + whether the listing is still published. */
export const resolveSavedJobs = (savedJobs, publishedJobs) => {
  if (!Array.isArray(savedJobs)) return [];
  return savedJobs.map((saved) => {
    const live = publishedJobs.find((job) => job.id === saved.id);
    return { ...(live || saved), savedAt: saved.savedAt, isAvailable: Boolean(live) };
  });
};

const postedTime = (job) => new Date(job.createdAt || job.posted || 0).getTime();

const RECOMMENDED_LIMIT = 20;
const LATEST_LIMIT = 6;

/**
 * Does a job ask for this skill? Whole words only ("Java" is not "JavaScript"), but "React" also finds "ReactJS" / "React.js".
 * One or two letters ("C", "R", "Go") are ordinary words in a long text, so they count in the title and skills only,
 * and "C" is neither "C#" nor "C++".
 */
const jobNeedsSkill = (fields, skill) => {
  const term = fold(skill);
  if (!term) return false;
  const headline = `${fields.title} | ${fields.skills}`;
  if (/^[a-z0-9]{1,2}$/.test(term)) return new RegExp(`(^|[^a-z0-9])${term}(?![a-z0-9+#])`).test(headline);
  const text = `${headline} | ${fields.body}`;
  const stem = term.replace(/\.?js$/, "");
  if (stem.length < 3) return containsTerm(text, term);
  if ([term, `${stem}js`, `${stem}.js`].some((spelling) => containsTerm(text, spelling))) return true;
  return stem !== term && containsTerm(headline, stem); // "ReactJS" finds "React", not the word "next" in a sentence
};

/**
 * Jobs that match at least one profile skill, most matches first, then newest (at most 20).
 * Without skills there is nothing to recommend from: only the few newest jobs, which the UI must label as such.
 */
export const rankRecommendedJobs = (publishedJobs, candidateSkills) => {
  const newestFirst = [...(publishedJobs || [])].sort((a, b) => postedTime(b) - postedTime(a));
  if (candidateSkills.length === 0) return newestFirst.slice(0, LATEST_LIMIT);
  return newestFirst
    .map((job) => {
      const fields = jobFields(job);
      return { ...job, matchedSkills: candidateSkills.filter((skill) => jobNeedsSkill(fields, skill)) };
    })
    .filter((job) => job.matchedSkills.length > 0)
    .sort((a, b) => b.matchedSkills.length - a.matchedSkills.length) // stable: ties stay newest first
    .slice(0, RECOMMENDED_LIMIT);
};

/** KPI counters shown in the dashboard header cards. */
export const computeApplicationStats = (applications, savedCount) =>
  applications.reduce(
    (acc, app) => {
      acc.total++;
      acc.applied++;
      if (app.status === "under_review" || app.status === "viewed") acc.viewed++;
      else if (app.status === "shortlisted") acc.shortlisted++;
      else if (app.status === "offered" || app.status === "accepted") acc.offers++;
      else if (app.status === "interview_scheduled" || app.status === "interviewed") acc.interviews++;
      else if (app.status === "rejected") acc.rejected++;
      return acc;
    },
    { total: 0, applied: 0, viewed: 0, shortlisted: 0, interviews: 0, offers: 0, rejected: 0, saved: savedCount }
  );
