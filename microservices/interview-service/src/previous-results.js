// Previous session results for the ai-service Planner (planner tools): the candidate's latest finished interview of the
// same track, read HERE from this service's own database (the report saved by history-store.js). Whatever the browser
// sends under `previous_results` is dropped by the caller, otherwise anyone could feed the Planner made-up weak topics.
// ai-service's PreviousResults model forbids extra keys and rejects bad values with 422 for the WHOLE start request, so
// only {topic_ref, score} is sent and every value is checked against the limits mirrored below.
const MAX_TOPICS = 12;
const TOPIC_REF_MAX = 120;
// Same pattern as ai-service's TOPIC_REF_PATTERN (models_interview_http.py).
const TOPIC_REF = /^[a-z0-9]+(\.[a-z0-9-]+)+$/;
const SCENARIO_PREFIX = "scn."; // scenario refs are not catalog topics: the spec drops them
const LEVELS = new Set(["fresher", "junior", "middle", "senior"]);
const FINALIZED_AT_MAX = 40;

// Latest finalized, not refunded, non-focus report of the SAME user and track (other than this session) with topics.
const PREVIOUS_SQL = `
  SELECT p.level, p.finalized_at, p.report->'topics' AS topics
  FROM interview_sessions cur
  JOIN interview_sessions p ON p.user_id = cur.user_id AND p.track = cur.track AND p.session_id <> cur.session_id
  WHERE cur.session_id = $1 AND cur.user_id = $2
    AND p.report ? 'topics' AND p.finalized_at IS NOT NULL AND p.refunded_at IS NULL
    AND p.session_kind IS DISTINCT FROM 'focus'
  ORDER BY p.finalized_at DESC
  LIMIT 1`;

/** report.topics -> [{ topic_ref, score }]: valid catalog_ref and a finite score in [0, 10] only, at most 12, in order. */
function topicsFromReport(report) {
  const topics = [];
  if (!Array.isArray(report?.topics)) return topics;
  for (const item of report.topics) {
    if (topics.length >= MAX_TOPICS) break;
    const ref = typeof item?.catalog_ref === "string" ? item.catalog_ref.trim() : "";
    const score = item?.score;
    if (!ref || ref.length > TOPIC_REF_MAX || ref.startsWith(SCENARIO_PREFIX) || !TOPIC_REF.test(ref)) continue;
    if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 10) continue;
    topics.push({ topic_ref: ref, score });
  }
  return topics;
}

/** { level?, finalized_at?, topics } of this user's previous session of the same track, or null when there is none. */
async function loadPreviousResults(pool, sessionId, userId) {
  const row = (await pool.query(PREVIOUS_SQL, [sessionId, userId])).rows[0];
  if (!row) return null;
  const topics = topicsFromReport({ topics: row.topics });
  if (!topics.length) return null;
  const result = { topics };
  if (LEVELS.has(row.level)) result.level = row.level;
  const finalizedAt = row.finalized_at ? new Date(row.finalized_at).toISOString() : "";
  if (finalizedAt && finalizedAt.length <= FINALIZED_AT_MAX) result.finalized_at = finalizedAt;
  return result;
}

module.exports = { topicsFromReport, loadPreviousResults, MAX_TOPICS, TOPIC_REF_MAX, TOPIC_REF };
