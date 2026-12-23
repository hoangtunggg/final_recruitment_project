// Postgres bookkeeping for interview-service: who owns which ai-service session, and how much each user spent today.
const { withTransaction, runtimeSettings } = require("@jobportal/service-kit");

// Client-chosen session id (also the ai-service session id); shared by the start route and the history routes.
const SESSION_ID = /^[A-Za-z0-9_-]{8,128}$/;
// Both limits are read on every use (admin screen value -> env INTERVIEW_DAILY_LIMIT / INTERVIEW_HELPER_DAILY_LIMIT -> 3 / 300), so a
// saved value applies without a restart (spec 021 FR-012); nothing may keep them in a constant.
const dailyLimit = () => runtimeSettings.get("interview.daily_limit");
// Paid helper calls (TTS, STT, CV / JD parsing) per user per day. One session ~ 15 turns x (speak + transcribe).
const helperDailyLimit = () => runtimeSettings.get("interview.helper_daily_limit");
// Re-sending a start for the same id counts as a retry only shortly after the first try (ai-service /api/start
// re-plans and overwrites the session, so an unlimited retry would be an unlimited free interview).
const RETRY_WINDOW = "5 minutes";

async function usedToday(db, userId) {
  const { rows } = await db.query(
    "SELECT count(*)::int AS used FROM interview_sessions WHERE user_id=$1 AND refunded_at IS NULL AND started_at >= date_trunc('day', now())",
    [userId]
  );
  return rows[0].used;
}

/**
 * Bind a client-chosen session id to the user before forwarding /api/start.
 * Serialised per user (advisory lock) so concurrent starts cannot overshoot the daily limit.
 * `handoff: {on, reviewId}` is the interview-handoff state (flag on, review asked for); without it the row is legacy (kind NULL).
 * Returns { status: "new" | "retry" | "forbidden" | "reused" | "quota" | "mismatch" | "revoked", kind }; only "new" charged
 * the quota (refundable). "mismatch" / "revoked" are answered before the quota is touched.
 */
async function claimSession(pool, { sessionId, userId, track, level, jobId, jobTitle, handoff }) {
  const on = Boolean(handoff?.on);
  const reviewId = on ? handoff.reviewId || null : null;
  return withTransaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [userId]);
    const existing = (await client.query(
      `SELECT user_id, finalized_at IS NULL AND started_at > now() - interval '${RETRY_WINDOW}' AS retryable, refunded_at IS NOT NULL AS refunded,
              session_kind, handoff_review_id, handoff_revoked_at IS NOT NULL AS revoked
       FROM interview_sessions WHERE session_id=$1 FOR UPDATE`,
      [sessionId]
    )).rows[0];
    if (!existing) {
      if (await usedToday(client, userId) >= dailyLimit()) return { status: "quota" };
      const kind = on && !reviewId ? "none" : null;
      await client.query(
        "INSERT INTO interview_sessions(session_id,user_id,track,level,job_id,job_title,session_kind,handoff_review_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
        [sessionId, userId, track, level, jobId, jobTitle, kind, reviewId]
      );
      return { status: "new", kind };
    }
    if (existing.user_id !== userId) return { status: "forbidden" };
    if (!existing.refunded && !existing.retryable) return { status: "reused" };
    if (on) {
      // K: what this session is bound to (a review asked for but not checked yet is "pending"); W: what this start wants.
      const kind = existing.session_kind ?? (existing.handoff_review_id ? "pending" : "none");
      const wantsFocus = Boolean(reviewId);
      if (wantsFocus && existing.revoked) return { status: "revoked" };
      if (kind === "none" ? wantsFocus : !wantsFocus || existing.handoff_review_id !== reviewId) return { status: "mismatch" };
    }
    if (!existing.refunded) return { status: "retry", kind: existing.session_kind };
    if (await usedToday(client, userId) >= dailyLimit()) return { status: "quota" };
    // A refunded id starts again: charged again, refundable again (flag off: back to a legacy row).
    // flag off: back to a legacy row, every handoff column cleared (ids, consent stamps, revoke / reconcile marks)
    const reset = on ? "" : `, session_kind=NULL, handoff_review_id=NULL, handoff_document_id=NULL, cv_studio_notice_version=NULL, cv_studio_granted_at=NULL,
      handoff_notice_version=NULL, handoff_granted_at=NULL, handoff_revoked_at=NULL, handoff_reconciled_at=NULL`;
    const { rows } = await client.query(`UPDATE interview_sessions SET refunded_at=NULL, started_at=now()${reset} WHERE session_id=$1 RETURNING session_kind`, [sessionId]);
    return { status: "new", kind: rows[0].session_kind };
  });
}

async function ownsSession(pool, sessionId, userId) {
  if (typeof sessionId !== "string") return false;
  return (await pool.query("SELECT 1 FROM interview_sessions WHERE session_id=$1 AND user_id=$2 AND refunded_at IS NULL", [sessionId, userId]))
    .rowCount > 0;
}

/** Counts one paid helper call; false when the user is over today's helper budget. */
async function takeHelperCall(pool, userId) {
  const { rows } = await pool.query(
    `INSERT INTO interview_helper_usage(user_id, day, calls) VALUES($1, current_date, 1)
     ON CONFLICT (user_id, day) DO UPDATE SET calls = interview_helper_usage.calls + 1 RETURNING calls`,
    [userId]
  );
  return rows[0].calls <= helperDailyLimit();
}

// Bookkeeping that runs while / after a response streams must never throw into the request (headers are sent).
async function quietly(logger, label, work) {
  try { await work(); } catch (error) { logger?.error({ err: error }, `${label} failed`); }
}

// Give the start back. While the kind is unlocked (NULL) no ai-service call can have happened: the row is deleted. Once the
// kind is locked the row stays, marked refunded (quota and history ignore it), so the kind / review cannot be swapped on a retry.
async function refundSession(pool, sessionId, userId) {
  const params = [sessionId, userId];
  const { rowCount } = await pool.query("DELETE FROM interview_sessions WHERE session_id=$1 AND user_id=$2 AND session_kind IS NULL", params);
  if (!rowCount) await pool.query("UPDATE interview_sessions SET refunded_at=now() WHERE session_id=$1 AND user_id=$2 AND refunded_at IS NULL", params);
}

module.exports = {
  SESSION_ID, dailyLimit, usedToday, claimSession, ownsSession, takeHelperCall, refundSession, quietly,
};
