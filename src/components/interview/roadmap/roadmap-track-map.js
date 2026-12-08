// Whole-track overview for the roadmap page (spec 016, US6): every catalog topic of the track at the session's level,
// with where the candidate stands on it across all interviews. The checkpoint path only lists what to do next; this
// map is the general picture. Topics come from report.track_topics (ai-service, catalog order); reports written before
// that field existed fall back to the topics seen in interviews plus skill_groups, flagged `complete: false`.
// "untested" (never asked) is never shown as weak (BRU-19).
import { ALMOST_SCORE, PASS_SCORE } from "./roadmap-checkpoints.js";

const norm = (text) => String(text || "").trim().toLowerCase();
const FALLBACK_GROUPS = ["cv_claimed_weak", "needs_work", "demonstrated", "untested"];

const statusOf = (latestScore) => {
  if (latestScore === null) return "untested";
  if (latestScore >= PASS_SCORE) return "done";
  return latestScore >= ALMOST_SCORE ? "almost" : "work";
};

/** Fallback topic list: technical topics already scored (not intro) + skill_groups entries, deduplicated by title. */
function fallbackTopics(topicHistory, skillGroups) {
  const seen = new Set();
  const out = [];
  const add = (title, topicRef) => {
    if (!title || seen.has(norm(title))) return;
    seen.add(norm(title));
    out.push({ topic_ref: topicRef || null, title, category: null });
  };
  topicHistory.forEach((history, title) => {
    if (history[0]?.phase !== "intro") add(title, null);
  });
  (skillGroups || []).filter((s) => FALLBACK_GROUPS.includes(s?.group)).forEach((s) => add(s.label || s.key, s.key));
  return out;
}

/**
 * @param {Array} trackTopics report.track_topics ([{topic_ref, title, category}]) or empty
 * @param {Map} topicHistory topic title -> [{score, phase, ...}] oldest first
 * @param {Array} skillGroups report.skill_groups (for market share and "CV claims it" marks)
 * @param {Array} planItems checkpoint items of the current roadmap (to mark topics that are in the plan)
 * @returns {{complete: boolean, groups: Array<{category: string|null, topics: Array}>, counts: Object}}
 *   topic = { key, title, status: done|almost|work|untested, latestScore, inPlan, marketShare, cvClaimed }
 */
export function buildTrackMap(trackTopics, topicHistory = new Map(), skillGroups = [], planItems = []) {
  const complete = trackTopics?.length > 0;
  const base = complete ? trackTopics : fallbackTopics(topicHistory, skillGroups);
  // Exact (case-insensitive) title match: report topic titles are the catalog titles; a loose match could lend one
  // topic another topic's scores
  const historyByTitle = new Map([...topicHistory].map(([title, history]) => [norm(title), history]));
  // Plan items -> map topics by topic_ref, else by exact title (a loose "contains" match could flag the wrong topic)
  const planned = new Set(
    planItems.filter((item) => item?.kind !== "presentation")
      .map((item) => base.find((t) => item.topic_ref && t.topic_ref === item.topic_ref)?.title ?? item.topic)
      .filter(Boolean)
      .map(norm)
  );
  const skillFor = (t) => (skillGroups || []).find((s) => (t.topic_ref && s?.key === t.topic_ref) || norm(s?.label) === norm(t.title));

  const groups = new Map();
  const counts = { total: 0, done: 0, almost: 0, work: 0, untested: 0 };
  base.forEach((t) => {
    const history = historyByTitle.get(norm(t.title)) || [];
    const latestScore = history.length ? history[history.length - 1].score : null;
    const skill = skillFor(t);
    const status = statusOf(latestScore);
    const topic = {
      key: t.topic_ref || t.title,
      title: t.title,
      status,
      latestScore,
      // A topic already passed is not flagged even if the roadmap (written from that same session) lists it
      inPlan: status !== "done" && planned.has(norm(t.title)),
      marketShare: typeof skill?.market_share === "number" ? skill.market_share : null,
      // Only next to a score: on a "not interviewed yet" chip it would contradict "not a weakness"
      cvClaimed: status !== "untested" && skill?.group === "cv_claimed_weak",
    };
    const category = t.category || null;
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(topic);
    counts.total += 1;
    counts[status] += 1;
  });
  return { complete, groups: [...groups].map(([category, topics]) => ({ category, topics })), counts };
}
