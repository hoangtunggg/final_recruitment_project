// Data for the /interview/roadmap page (spec 016, US6): built from the interview history the candidate already has,
// so no new API is needed. The current roadmap is the one in the newest finished report that has one; its progress
// block (roadmap_progress) is ai-service's verdict on the roadmap before it, checked by re-interviewing.
import { fetchHistory, fetchHistoryItem } from "../../../services/interviewService";

/** At most this many finished sessions are opened (one request each); older ones only count in the summary. */
export const MAX_DETAILS = 8;

const hasRoadmap = (report) => report?.roadmap_stages?.length > 0 || report?.study_plan?.length > 0;

/**
 * Pure: history list + opened sessions -> what the page shows.
 * `details` are full history items ({session_id, started_at, track, report, ...}), newest first.
 */
export function buildRoadmapView(list, details) {
  const finished = (list || []).filter((item) => item.has_report);
  const source = (details || []).find((item) => hasRoadmap(item.report)) || null;
  const report = source?.report || null;
  return {
    finishedCount: finished.length,
    sessions: finished.slice(0, MAX_DETAILS),
    source,
    stages: report?.roadmap_stages || [],
    studyPlan: report?.study_plan || [],
    progress: report?.roadmap_progress?.items || [],
    skillGroups: report?.skill_groups || [],
  };
}

/** Loader for useInterviewHistoryLoader: the list, then the newest finished sessions in parallel. */
export async function fetchLearningRoadmap(signal) {
  const list = await fetchHistory(signal);
  const ids = (list || []).filter((item) => item.has_report).slice(0, MAX_DETAILS).map((item) => item.session_id);
  const details = await Promise.all(ids.map((id) => fetchHistoryItem(id, signal)));
  return buildRoadmapView(list, details);
}
