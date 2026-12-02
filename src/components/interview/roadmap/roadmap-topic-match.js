// Links a roadmap item (or a roadmap_progress entry) to the interview topic it is about. Report topics only carry a
// display title and a phase (no catalog id), and roadmap titles are written by the agent, so an exact title match
// misses cases such as the presentation item "Giới thiệu bản thân trong phỏng vấn" vs the topic "Giới thiệu bản thân".
// Rules: presentation items -> the intro-phase topic; otherwise exact title, then one title containing the other.

const norm = (text) => String(text || "").trim().toLowerCase();

/** Picks the key of `candidates` ([{ title, phase }]) that `item` ({ topic | title, kind? }) is about, or null. */
export function matchTopicTitle(item, candidates) {
  const list = (candidates || []).filter((c) => c?.title);
  if (!item || !list.length) return null;
  if (item.kind === "presentation") return list.find((c) => c.phase === "intro")?.title ?? null;
  const wanted = norm(item.topic ?? item.title);
  if (!wanted) return null;
  const exact = list.find((c) => norm(c.title) === wanted);
  if (exact) return exact.title;
  const loose = list.find((c) => wanted.includes(norm(c.title)) || norm(c.title).includes(wanted));
  return loose?.title ?? null;
}

/** Score history of the topic `item` is about: topicHistory = Map(title -> [{ score, phase, ... }]). */
export function historyForItem(item, topicHistory) {
  const candidates = [...topicHistory.entries()].map(([title, history]) => ({ title, phase: history[0]?.phase }));
  const title = matchTopicTitle(item, candidates);
  return title ? topicHistory.get(title) : [];
}

/** Score (0–10) of the topic `item` is about in one report, or null. */
export function scoreInReport(report, item) {
  const topics = report?.topics || [];
  const title = matchTopicTitle(item, topics);
  const topic = topics.find((t) => t.title === title);
  return typeof topic?.score === "number" && Number.isFinite(topic.score) ? topic.score : null;
}
