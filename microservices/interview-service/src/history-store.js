// Postgres side of the interview history: save the report + answers of a finished interview, list a user's past
// sessions and open one. Every read is scoped to the owner; interview_answers rows follow their session (CASCADE).
const { withTransaction } = require("@jobportal/service-kit");

// numeric comes back from node-postgres as a string: cast to float8 so the API returns real numbers. The score
// cast is guarded: one report with a non-numeric overall.score must not make the whole list fail.
const SCORE_SQL = `CASE WHEN jsonb_typeof(report->'overall'->'score') = 'number'
                        THEN (report->'overall'->>'score')::float8 END`;

/**
 * Report + answers of one finalized interview, in one transaction. Idempotent: the "send the report again" button
 * re-sends the same answers, which overwrite the rows of the same turn numbers.
 */
async function saveFinalized(pool, { sessionId, report, durationS, endReason, answers }) {
  await withTransaction(pool, async (client) => {
    await client.query(
      `UPDATE interview_sessions
       SET report=$2::jsonb, duration_s=$3, end_reason=$4, finalized_at=now()
       WHERE session_id=$1`,
      [sessionId, report ? JSON.stringify(report) : null, durationS, endReason]
    );
    for (const item of answers) {
      await client.query(
        `INSERT INTO interview_answers(session_id, turn_number, question, answer, answer_source, turn_score)
         VALUES($1,$2,$3,$4,$5,$6)
         ON CONFLICT (session_id, turn_number) DO UPDATE
         SET question=EXCLUDED.question, answer=EXCLUDED.answer,
             answer_source=EXCLUDED.answer_source, turn_score=EXCLUDED.turn_score`,
        [sessionId, item.turn_number, item.question, item.answer, item.answer_source, item.turn_score]
      );
    }
  });
}

/** Newest first. has_report = false: the interview was left unfinished (or finished before history existed). */
async function listHistory(pool, userId, limit = 50) {
  const { rows } = await pool.query(
    `SELECT session_id, track, level, job_id, job_title, started_at, finalized_at, duration_s, end_reason,
            ${SCORE_SQL} AS score,
            report->'overall'->>'verdict' AS verdict,
            (report IS NOT NULL) AS has_report
     FROM interview_sessions WHERE user_id=$1
     ORDER BY started_at DESC LIMIT $2`,
    [userId, limit]
  );
  return rows;
}

/** One session of this user with its report and answers; null when it does not exist or belongs to someone else. */
async function getHistory(pool, sessionId, userId) {
  const session = (await pool.query(
    `SELECT session_id, track, level, job_id, job_title, started_at, finalized_at, duration_s, end_reason,
            ${SCORE_SQL} AS score, report, (report IS NOT NULL) AS has_report
     FROM interview_sessions WHERE session_id=$1 AND user_id=$2`,
    [sessionId, userId]
  )).rows[0];
  if (!session) return null;
  const { rows: answers } = await pool.query(
    `SELECT turn_number, question, answer, answer_source, turn_score::float8 AS turn_score
     FROM interview_answers WHERE session_id=$1 ORDER BY turn_number`,
    [sessionId]
  );
  return { ...session, answers };
}

module.exports = { saveFinalized, listHistory, getHistory };
