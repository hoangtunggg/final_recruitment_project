// "What you have achieved" on the /interview/roadmap page (spec 016 US6 scenario 4, clarified 2026-12-02). Everything
// comes from saved interview reports, nothing is ticked by hand:
// - confirmed: roadmap items a later interview confirmed (roadmap_progress status "done") in ANY opened session. The
//   agent leaves a confirmed topic out of the next roadmap, so without this list the achievement would vanish.
// - strong: topics of the newest interview that already reach the pass mark.
// - improved: topics whose score went up from their first to their latest interview.
import { PASS_SCORE } from "./roadmap-checkpoints";

const isNumber = (value) => typeof value === "number" && Number.isFinite(value);

/** Score of the topic titled `title` in one report (0–10), or null. */
const scoreIn = (report, title) => {
  const topic = (report?.topics || []).find((t) => t?.title === title);
  return topic && isNumber(topic.score) ? topic.score : null;
};

/**
 * @param {Array} details same-track history items ({session_id, started_at, report}), newest first
 * @param {Map} topicHistory topic title -> [{session_id, started_at, score}] oldest first
 * @returns {{confirmed: Array, strong: Array, improved: Array, closest: object|null}}
 */
export function buildAchievements(details, topicHistory = new Map()) {
  const sessions = details || [];
  const byId = new Map(sessions.map((item) => [item.session_id, item]));

  // Newest first, so the first "done" seen for a topic is its latest confirmation
  const confirmed = [];
  const seen = new Set();
  sessions.forEach((item) => {
    (item.report?.roadmap_progress?.items || []).forEach((entry) => {
      const key = entry?.topic_ref || entry?.title;
      if (entry?.status !== "done" || !key || seen.has(key)) return;
      seen.add(key);
      const evidenceId = entry.evidence_session_id || item.session_id;
      const evidence = byId.get(evidenceId) || item;
      const title = entry.title || entry.topic_ref;
      confirmed.push({
        key,
        title,
        sessionId: evidenceId,
        startedAt: evidence.started_at || null,
        score: scoreIn(evidence.report, entry.title),
      });
    });
  });

  const latest = sessions.find((item) => item.report?.topics?.length) || null;
  const confirmedTitles = new Set(confirmed.map((c) => c.title));
  const strong = (latest?.report?.topics || [])
    .filter((t) => t?.title && isNumber(t.score) && t.score >= PASS_SCORE && !confirmedTitles.has(t.title))
    .map((t) => ({ key: t.title, title: t.title, score: t.score, sessionId: latest.session_id, startedAt: latest.started_at }))
    .sort((a, b) => b.score - a.score);

  const improved = [];
  let closest = null;
  topicHistory.forEach((history, title) => {
    const first = history[0];
    const last = history[history.length - 1];
    if (history.length > 1 && last.score > first.score) {
      improved.push({ key: title, title, from: first.score, to: last.score, sessions: history.length, sessionId: last.session_id });
    }
    if (last.score < PASS_SCORE && (!closest || last.score > closest.score)) {
      closest = { title, score: last.score, sessionId: last.session_id };
    }
  });
  improved.sort((a, b) => b.to - b.from - (a.to - a.from));

  return { confirmed, strong, improved, closest };
}
