// Data for the /interview/roadmap page (spec 016, US6): built from the interview history the candidate already has,
// so no new API is needed. The current roadmap is the one in the newest finished report that has one; its progress
// block (roadmap_progress) is ai-service's verdict on the roadmap before it, checked by re-interviewing. Per-topic
// scores of every opened session show how each checkpoint topic moved from one interview to the next.
import { fetchHistory, fetchHistoryItem } from "../../../services/interviewService";
import { buildRoadmapView, MAX_DETAILS } from "./learning-roadmap-view.js";

export { buildRoadmapView, MAX_DETAILS, topicScoreHistory } from "./learning-roadmap-view.js";

/** Loader for useInterviewHistoryLoader: the list, then the newest finished sessions in parallel. */
export async function fetchLearningRoadmap(signal) {
  const list = await fetchHistory(signal);
  const ids = (list || []).filter((item) => item.has_report).slice(0, MAX_DETAILS).map((item) => item.session_id);
  const details = await Promise.all(ids.map((id) => fetchHistoryItem(id, signal)));
  return buildRoadmapView(list, details);
}
