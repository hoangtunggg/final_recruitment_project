// Turns a roadmap (stages of items) into the ordered checkpoints of the roadmap path (spec 016, US6).
// A checkpoint is done only when a LATER interview confirmed it: in practice roadmap_progress status "done" (a later
// scored session usually writes its own roadmap and becomes the source); as a guard, also a topic score at the pass
// mark in a session after the one that wrote this roadmap. The source session's own score never ticks it. The candidate can never tick it by hand. Between "not started"
// and "done" the topic's latest interview score shows how close it is.
// Presentation items (kind "presentation") are not a technical topic: they go to `extras`, shown apart from the
// numbered path, so a stage about async code does not end with "prepare your project pitch".
import { historyForItem } from "./roadmap-topic-match.js";
import { PASS_SCORE } from "../interview-score-bands.js";

/** Pass mark of a checkpoint on the report's 0–10 scale: done_when says "average >= 2.75/4" = 6.875/10. */
export { PASS_SCORE };
/** From this latest score on, a checkpoint that is not done yet is shown as "almost there". */
export const ALMOST_SCORE = 6;

const progressByTopic = (progress) => {
  const map = new Map();
  (progress || []).forEach((entry) => {
    if (entry?.topic_ref) map.set(entry.topic_ref, entry);
  });
  return map;
};

/** Stage title without a leading "Giai đoạn 2:" / "Stage 2 -" the agent may write: the page adds its own number. */
export const stageTitleText = (title) =>
  String(title || "").replace(/^\s*(giai đoạn|stage)\s*\d+\s*[:.\-–—]?\s*/i, "").trim();

const time = (value) => {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

/** True when a session strictly after `sinceStartedAt` scored the topic at the pass mark (no source time: none count). */
const passedLater = (history, sinceStartedAt) => {
  const since = time(sinceStartedAt);
  if (since === null) return false;
  return history.some((entry) => time(entry.started_at) > since && entry.score >= PASS_SCORE);
};

/**
 * @param {Array} stages roadmap_stages ([{title, goal, items}]); when empty, `studyPlan` is one untitled stage
 * @param {Map} topicHistory topic title -> [{session_id, started_at, score}] oldest first (learning-roadmap-data)
 * @param {string|null} sinceStartedAt started_at of the session that wrote this roadmap
 * @returns {{checkpoints: Array, extras: Array, currentIndex: number, doneCount: number}}
 *   checkpoint = { key, index, stageIndex, stageNumber, stageTitle, firstOfStage, item, status, recheck, history,
 *   latestScore, extra }; stageNumber counts only stages that still have path checkpoints (1-based).
 *   `index` runs over [...checkpoints, ...extras], so one index selects either.
 *   status: "done" | "almost" | "upcoming"
 */
export function buildCheckpoints(stages, studyPlan, progress, topicHistory = new Map(), sinceStartedAt = null) {
  const source = stages?.length > 0 ? stages : studyPlan?.length > 0 ? [{ title: "", items: studyPlan }] : [];
  const checks = progressByTopic(progress);
  const make = (item, stageIndex, itemIndex, stage) => {
    const entry = item?.topic_ref ? checks.get(item.topic_ref) : undefined;
    const history = historyForItem(item, topicHistory);
    const latestScore = history.length ? history[history.length - 1].score : null;
    const done = entry?.status === "done" || passedLater(history, sinceStartedAt);
    return {
      key: `${stageIndex}-${itemIndex}`,
      stageIndex,
      stageTitle: stageTitleText(stage.title),
      item,
      status: done ? "done" : latestScore !== null && latestScore >= ALMOST_SCORE ? "almost" : "upcoming",
      recheck: entry || null,
      history,
      latestScore,
    };
  };

  const checkpoints = [];
  const extras = [];
  let stageNumber = 0;
  source.forEach((stage, stageIndex) => {
    let first = true;
    (stage.items || []).forEach((item, itemIndex) => {
      const cp = make(item, stageIndex, itemIndex, stage);
      if (item?.kind === "presentation") {
        extras.push({ ...cp, extra: true, firstOfStage: false, stageNumber: 0 });
        return;
      }
      if (first) stageNumber += 1;
      checkpoints.push({ ...cp, extra: false, firstOfStage: first, stageNumber, index: checkpoints.length });
      first = false;
    });
  });
  extras.forEach((cp, i) => {
    cp.index = checkpoints.length + i;
  });
  const currentIndex = checkpoints.findIndex((cp) => cp.status !== "done");
  if (currentIndex >= 0) checkpoints[currentIndex].isCurrent = true;
  return {
    checkpoints,
    extras,
    currentIndex,
    doneCount: checkpoints.filter((cp) => cp.status === "done").length,
  };
}
