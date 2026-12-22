// Pure part of the /interview/roadmap data (spec 016, US6): history list + opened sessions -> what the page shows.
// No network import, so `node --test` loads it and the ai-service finalize fixtures run through it
// (tests/unit/interview-report-contract.test.js).
import { buildAchievements } from "./roadmap-achievements.js";

/** At most this many finished sessions are opened PER TRACK (one request each); older ones only count in the summary. */
export const MAX_DETAILS = 8;
/** Cap on requests across all tracks, so a candidate with many tracks does not fire dozens of requests. */
export const MAX_TOTAL_DETAILS = 24;

/**
 * Session ids to open: the newest finished sessions of EACH track (newest track first), so a candidate who practised
 * two positions (e.g. AI Engineer, then Java Backend) still gets both roadmaps even after many sessions of one track.
 */
export function detailIdsToOpen(list, perTrack = MAX_DETAILS, total = MAX_TOTAL_DETAILS) {
  const perTrackCount = new Map();
  const ids = [];
  for (const item of list || []) {
    if (!item.has_report || ids.length >= total) continue;
    const count = perTrackCount.get(item.track) || 0;
    if (count >= perTrack) continue;
    perTrackCount.set(item.track, count + 1);
    ids.push(item.session_id);
  }
  return ids;
}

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
 * `track` picks which track's roadmap to show; unknown or omitted -> the track of the newest roadmap.
 * `tracks` lists every track that has a roadmap (newest first): one tab each on the page. A track whose sessions all
 * ended before a roadmap was made (e.g. stopped in the intro) has nothing to show, so it gets no tab.
 */
export function buildRoadmapView(list, details, track) {
  const finished = (list || []).filter((item) => item.has_report);
  const withRoadmap = (details || []).filter((item) => hasRoadmap(item.report));
  const tracks = [...new Set(withRoadmap.map((item) => item.track))];
  const selected = tracks.includes(track) ? track : tracks[0];
  const source = withRoadmap.find((item) => item.track === selected) || null;
  const report = source?.report || null;
  // Same track as the roadmap: scores of another track's interviews say nothing about these checkpoints
  const sameTrack = (details || []).filter((item) => !source || item.track === source.track);
  const topicHistory = topicScoreHistory(sameTrack);
  return {
    finishedCount: finished.length,
    tracks,
    track: source ? selected : null,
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
