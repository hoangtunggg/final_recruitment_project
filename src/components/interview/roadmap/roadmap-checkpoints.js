// Turns a roadmap (stages of items) into the ordered checkpoints of the roadmap path (spec 016, US6).
// A checkpoint is done only when a later interview confirmed it (roadmap_progress status "done"): the candidate can
// never tick it by hand. The current checkpoint is the first one that is not done.

/** Status of a topic in the newest progress block: "done" | "not_yet" | "not_rechecked" | null. */
const progressByTopic = (progress) => {
  const map = new Map();
  (progress || []).forEach((entry) => {
    if (entry?.topic_ref) map.set(entry.topic_ref, entry);
  });
  return map;
};

/**
 * @param {Array} stages roadmap_stages ([{title, goal, items}]); when empty, `studyPlan` is one untitled stage
 * @returns {{checkpoints: Array, currentIndex: number, doneCount: number}}
 *   checkpoint = { key, index, stageIndex, stageTitle, stageGoal, firstOfStage, item, status, recheck }
 */
export function buildCheckpoints(stages, studyPlan, progress) {
  const source = stages?.length > 0 ? stages : studyPlan?.length > 0 ? [{ title: "", goal: "", items: studyPlan }] : [];
  const checks = progressByTopic(progress);
  const checkpoints = [];
  source.forEach((stage, stageIndex) => {
    (stage.items || []).forEach((item, itemIndex) => {
      const entry = item?.topic_ref ? checks.get(item.topic_ref) : undefined;
      checkpoints.push({
        key: `${stageIndex}-${itemIndex}`,
        index: checkpoints.length,
        stageIndex,
        stageTitle: stage.title || "",
        stageGoal: stage.goal || "",
        firstOfStage: itemIndex === 0,
        item,
        status: entry?.status === "done" ? "done" : "upcoming",
        recheck: entry || null,
      });
    });
  });
  const currentIndex = checkpoints.findIndex((cp) => cp.status !== "done");
  if (currentIndex >= 0) checkpoints[currentIndex].status = "current";
  return {
    checkpoints,
    currentIndex,
    doneCount: checkpoints.filter((cp) => cp.status === "done").length,
  };
}
