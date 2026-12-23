// Data for the /interview/roadmap page (spec 016, US6): built from the interview history the candidate already has,
// so no new API is needed. Each track (position practised) has its own roadmap: the one in the newest finished report
// of that track that has one; its progress block (roadmap_progress) is ai-service's verdict on the previous roadmap of
// the same track, checked by re-interviewing. Per-topic scores of the opened sessions show how each checkpoint moved.
import { fetchHistory, fetchHistoryItem } from "../../../services/interviewService";
import { detailIdsToOpen } from "./learning-roadmap-view.js";

export { buildRoadmapView, detailIdsToOpen, MAX_DETAILS, topicScoreHistory } from "./learning-roadmap-view.js";

/**
 * Loader for useInterviewHistoryLoader: the list, then the newest finished sessions of every track in parallel.
 * Returns the raw `{ list, details }`; the page builds the view of the selected track, so switching tracks needs
 * no new request.
 */
export async function fetchLearningRoadmap(signal) {
  const list = await fetchHistory(signal);
  const details = await Promise.all(detailIdsToOpen(list).map((id) => fetchHistoryItem(id, signal)));
  return { list: list || [], details };
}
