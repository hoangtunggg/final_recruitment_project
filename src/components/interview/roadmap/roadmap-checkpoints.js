// Turns a roadmap (stages of items) into the ordered checkpoints of the roadmap path (spec 016, US6).
// A checkpoint is done only when a later interview confirmed it (roadmap_progress status "done"): the candidate can
// never tick it by hand. Between "not started" and "done" the topic's latest interview score shows how close it is.
import { historyForItem } from "./roadmap-topic-match";

/** Pass mark of a checkpoint on the report's 0–10 scale: done_when says "average >= 3/4" = 7.5/10. */
export const PASS_SCORE = 7.5;
/** From this latest score on, a checkpoint that is not done yet is shown as "almost there". */
export const ALMOST_SCORE = 6;

const progressByTopic = (progress) => {
  const map = new Map();
  (progress || []).forEach((entry) => {
    if (entry?.topic_ref) map.set(entry.topic_ref, entry);
  });
  return map;
};

/**
 * @param {Array} stages roadmap_stages ([{title, goal, items}]); when empty, `studyPlan` is one untitled stage
 * @param {Map} topicHistory topic title -> [{session_id, started_at, score}] oldest first (learning-roadmap-data)
 * @returns {{checkpoints: Array, currentIndex: number, doneCount: number}}
 *   checkpoint = { key, index, stageIndex, stageTitle, firstOfStage, item, status, recheck, history, latestScore }
 *   status: "done" | "current" | "almost" | "upcoming"
 */
export function buildCheckpoints(stages, studyPlan, progress, topicHistory = new Map()) {
  const source = stages?.length > 0 ? stages : studyPlan?.length > 0 ? [{ title: "", items: studyPlan }] : [];
  const checks = progressByTopic(progress);
  const checkpoints = [];
  source.forEach((stage, stageIndex) => {
    (stage.items || []).forEach((item, itemIndex) => {
      const entry = item?.topic_ref ? checks.get(item.topic_ref) : undefined;
      const history = historyForItem(item, topicHistory);
      const latestScore = history.length ? history[history.length - 1].score : null;
      const done = entry?.status === "done" || (latestScore !== null && latestScore >= PASS_SCORE);
      checkpoints.push({
        key: `${stageIndex}-${itemIndex}`,
        index: checkpoints.length,
        stageIndex,
        stageTitle: stage.title || "",
        firstOfStage: itemIndex === 0,
        item,
        status: done ? "done" : latestScore !== null && latestScore >= ALMOST_SCORE ? "almost" : "upcoming",
        recheck: entry || null,
        history,
        latestScore,
      });
    });
  });
  const currentIndex = checkpoints.findIndex((cp) => cp.status !== "done");
  if (currentIndex >= 0) checkpoints[currentIndex].isCurrent = true;
  return {
    checkpoints,
    currentIndex,
    doneCount: checkpoints.filter((cp) => cp.status === "done").length,
  };
}
