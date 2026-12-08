// Pure part of the /interview/roadmap data (spec 016, US6): history list + opened sessions -> what the page shows.
// No network import, so `node --test` loads it and the ai-service finalize fixtures run through it
// (tests/unit/interview-report-contract.test.js).
import { buildAchievements } from "./roadmap-achievements.js";

/** At most this many finished sessions are opened (one request each); older ones only count in the summary. */
export const MAX_DETAILS = 8;

const hasRoadmap = (report) => report?.roadmap_stages?.length > 0 || report?.study_plan?.length > 0;
const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * Topic title -> [{ session_id, started_at, score, phase }] oldest first, from report.topics (0–10 scale).
 * Report topic ids are per-session plan ids (t1, t2 ...), so the catalog title is the stable key.
 */
export function topicScoreHistory(detailsNewestFirst) {
  const history = new Map();
  [...(detailsNewestFirst || [])].reverse().forEach((item) => {
    (item.report?.topics || []).forEach((topic) => {
      if (!topic?.title || !isNumber(topic.score)) return;
      if (!history.has(topic.title)) history.set(topic.title, []);
      history.get(topic.title).push({
        session_id: item.session_id,
        started_at: item.started_at,
        score: topic.score,
        phase: topic.phase,
      });
    });
  });
  return history;
}

/**
 * Pure: history list + opened sessions -> what the page shows.
 * `details` are full history items ({session_id, started_at, track, report, ...}), newest first.
 */
export function buildRoadmapView(list, details) {
  const finished = (list || []).filter((item) => item.has_report);
  const source = (details || []).find((item) => hasRoadmap(item.report)) || null;
  const report = source?.report || null;
  // Same track as the roadmap: scores of another track's interviews say nothing about these checkpoints
  const sameTrack = (details || []).filter((item) => !source || item.track === source.track);
  const topicHistory = topicScoreHistory(sameTrack);
  return {
    finishedCount: finished.length,
    source,
    stages: report?.roadmap_stages || [],
    studyPlan: report?.study_plan || [],
    progress: report?.roadmap_progress?.items || [],
    skillGroups: report?.skill_groups || [],
    trackTopics: report?.track_topics || [],
    topicHistory,
    achievements: buildAchievements(sameTrack, topicHistory),
    scoreTrend: [...sameTrack]
      .reverse()
      .map((item) => item.report?.overall?.score)
      .filter(isNumber),
  };
}
