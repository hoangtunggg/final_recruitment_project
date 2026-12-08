// Cross-session learning roadmap (spec 016 FR-024): when a candidate finishes a second interview of the same track,
// ai-service marks which items of the previous roadmap are now done. The previous roadmap is read HERE, from this
// service's own database (it was saved with the report by history-store.js); whatever the browser sends under
// `previous_roadmap` is dropped, otherwise anyone could feed ai-service a made-up roadmap.
const MAX_ITEMS = 12; // ai-service rejects more (422)
const TITLE_MAX = 150;
// Length caps of ai-service's PreviousRoadmap model. This service accepts session ids up to 128 characters, so one
// over-long id (or ref) read from the DB would make ai-service answer 422 to every finalize of that user and track.
const SESSION_ID_MAX = 64;
const TOPIC_REF_MAX = 120;
// Same pattern as ai-service's catalog ids: a malformed ref would make ai-service reject the WHOLE finalize (422).
const TOPIC_REF = /^[a-z0-9]+(\.[a-z0-9-]+)+$/;

// Latest finalized report of the SAME user and track (other than this session) that carries a roadmap.
const PREVIOUS_SQL = `
  SELECT p.session_id, p.report->'roadmap_stages' AS stages
  FROM interview_sessions cur
  JOIN interview_sessions p ON p.user_id = cur.user_id AND p.track = cur.track AND p.session_id <> cur.session_id
  WHERE cur.session_id = $1 AND cur.user_id = $2
    AND p.report ? 'roadmap_stages' AND p.finalized_at IS NOT NULL
  ORDER BY p.finalized_at DESC
  LIMIT 1`;

/** roadmap_stages -> [{ item_id: "s{stage}i{index}" (1-based), topic_ref, title }], only items with a valid topic_ref. */
function itemsFromStages(stages) {
  const items = [];
  if (!Array.isArray(stages)) return items;
  stages.forEach((stage, stageIndex) => {
    if (!Array.isArray(stage?.items)) return;
    stage.items.forEach((item, index) => {
      const ref = typeof item?.topic_ref === "string" ? item.topic_ref.trim() : "";
      if (items.length >= MAX_ITEMS || ref.length > TOPIC_REF_MAX || !TOPIC_REF.test(ref)) return;
      const title = typeof item.topic === "string" ? item.topic.trim().slice(0, TITLE_MAX) : "";
      items.push({ item_id: `s${stageIndex + 1}i${index + 1}`, topic_ref: ref, title });
    });
  });
  return items;
}

/** { session_id, items } of the previous roadmap of this user's session, or null when there is none to compare with. */
async function loadPreviousRoadmap(pool, sessionId, userId) {
  const row = (await pool.query(PREVIOUS_SQL, [sessionId, userId])).rows[0];
  const items = row && row.session_id.length <= SESSION_ID_MAX ? itemsFromStages(row.stages) : [];
  return items.length ? { session_id: row.session_id, items } : null;
}

/**
 * Body for ai-service /api/finalize: the browser's `answers` (ours, saved to history) and any `previous_roadmap` are
 * removed, then the roadmap built from the database is attached when there is one. A database error is logged and
 * the finalize goes without the field: it must never block the summary. A retry runs the same query (this session
 * excluded), so it gets the same result.
 */
async function buildFinalizeUpstream(pool, body, userId, logger) {
  const { answers, previous_roadmap: _ignored, ...upstreamBody } = body ?? {};
  try {
    const previous = await loadPreviousRoadmap(pool, upstreamBody.session_id, userId);
    if (previous) upstreamBody.previous_roadmap = previous;
  } catch (error) {
    logger?.error({ err: error }, "load previous roadmap failed");
  }
  return { answers, upstreamBody };
}

module.exports = {
  itemsFromStages,
  loadPreviousRoadmap,
  buildFinalizeUpstream,
  // Limits mirrored from ai-service's PreviousRoadmap model; test/ai-contract.test.js checks them against its schema.
  MAX_ITEMS,
  TITLE_MAX,
  SESSION_ID_MAX,
  TOPIC_REF_MAX,
  TOPIC_REF,
};
