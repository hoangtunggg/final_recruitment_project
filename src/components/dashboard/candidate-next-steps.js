// "What to do next" on the candidate overview: up to three concrete actions built from real data only (resumes,
// applications, AI interview history). No data, no item: an unknown history (failed request) adds no interview item.
import { PASS_SCORE } from "../interview/interview-score-bands.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const PRACTICE_GAP_DAYS = 7;
export const MAX_NEXT_STEPS = 3;

const newest = (items) =>
  [...items].sort((a, b) => new Date(b.started_at || 0).getTime() - new Date(a.started_at || 0).getTime())[0];

/**
 * @param {{ resumesCount: number, applicationsCount: number, history: Array|null, now?: number }} input
 *        history = /api/interviews/history items (null while unknown or after an error)
 * @returns {Array<{ id: string, values?: object }>} ids map to candidate:nextSteps.<id> texts and targets
 */
export function buildCandidateNextSteps({ resumesCount, applicationsCount, history, now = Date.now() }) {
  const steps = [];
  if (resumesCount === 0) steps.push({ id: "uploadCv" });

  if (Array.isArray(history)) {
    if (history.length === 0) {
      steps.push({ id: "firstInterview" });
    } else {
      const last = newest(history);
      const startedAt = new Date(last.started_at || 0).getTime();
      const days = Math.floor((now - startedAt) / DAY_MS);
      if (startedAt > 0 && days >= PRACTICE_GAP_DAYS) steps.push({ id: "practiceAgain", values: { days } });
      const lastScored = newest(history.filter((item) => item.has_report && typeof item.score === "number"));
      if (lastScored && lastScored.score < PASS_SCORE) steps.push({ id: "followRoadmap", values: { score: lastScored.score } });
    }
  }

  if (applicationsCount === 0) steps.push({ id: "firstApplication" });
  return steps.slice(0, MAX_NEXT_STEPS);
}
