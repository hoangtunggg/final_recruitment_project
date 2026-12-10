// Postgres side of the interview handoff: bind a session to a kind ('none' | 'focus') before any ai-service call, and remove the
// review links when the consent is revoked. Stores ids, consent versions and times only - never review content.

/**
 * Lock the kind of a session in ONE statement (= one transaction): before the AI call, after the checks.
 * kind 'focus' stores the document id and both consents (notice version + granted_at, as received from resume-service);
 * kind 'none' clears the review link. Returns { status: "ok", kind } | { status: "revoked" } | { status: "mismatch" }
 * (a concurrent request locked the other kind or review, or the session is gone / refunded / not the user's).
 */
async function lockKind(db, { sessionId, userId, kind, reviewId = null, documentId = null, consents = null }) {
  const focus = kind === "focus";
  const c = focus ? consents : null;
  const { rows } = await db.query(
    `UPDATE interview_sessions SET session_kind = $3::varchar,
            handoff_review_id = CASE WHEN $3::text = 'focus' THEN handoff_review_id END, handoff_document_id = $4::uuid,
            cv_studio_notice_version = $5, cv_studio_granted_at = $6::timestamptz, handoff_notice_version = $7, handoff_granted_at = $8::timestamptz
      WHERE session_id = $1 AND user_id = $2 AND refunded_at IS NULL AND handoff_revoked_at IS NULL
        AND handoff_review_id IS NOT DISTINCT FROM $9::uuid AND (session_kind IS NULL OR session_kind = $3::varchar)
      RETURNING session_kind`,
    [sessionId, userId, kind, focus ? documentId : null, c?.cv_studio.notice_version ?? null, c?.cv_studio.granted_at ?? null,
      c?.interview_handoff.notice_version ?? null, c?.interview_handoff.granted_at ?? null, reviewId]
  );
  if (rows[0]) return { status: "ok", kind: rows[0].session_kind };
  const row = (await db.query("SELECT handoff_revoked_at FROM interview_sessions WHERE session_id=$1 AND user_id=$2", [sessionId, userId])).rows[0];
  return { status: row?.handoff_revoked_at ? "revoked" : "mismatch" };
}

/**
 * The consent was revoked at `revokedAt`: unlink every live session of the user that started before it. A session started later
 * checked the consent after the revocation. A running interview keeps its kind; only the review / document ids are removed.
 * Idempotent. Returns the number of sessions marked.
 */
async function markRevoked(db, { userId, revokedAt }) {
  const { rowCount } = await db.query(
    `UPDATE interview_sessions SET handoff_revoked_at = now(), handoff_review_id = NULL, handoff_document_id = NULL
      WHERE user_id = $1 AND handoff_revoked_at IS NULL AND (handoff_review_id IS NOT NULL OR session_kind = 'focus') AND started_at <= $2::timestamptz`,
    [userId, revokedAt]
  );
  return rowCount;
}

// A session the reconciler found out of consent: same effect as the event, by session id. Idempotent. Returns the number marked.
async function revokeSessions(db, sessionIds) {
  const { rowCount } = await db.query(
    `UPDATE interview_sessions SET handoff_revoked_at = now(), handoff_review_id = NULL, handoff_document_id = NULL
      WHERE session_id = ANY($1::varchar[]) AND handoff_revoked_at IS NULL`,
    [sessionIds]
  );
  return rowCount;
}

// A session older than this is over (interviews last minutes): its link is no longer checked, it is closed.
const ENDED_AFTER = "24 hours";

/**
 * Reconciliation batch: the live sessions that still hold a review link, least recently checked first. Claimed and stamped in ONE
 * statement (FOR UPDATE SKIP LOCKED), so concurrent reconcilers (replicas) get different rows; a row is not offered again before
 * `intervalMs`. Sessions younger than 2 minutes are left to the start flow (claim -> check -> lock).
 */
async function claimReconcileBatch(db, { limit = 50, intervalMs = 600000 } = {}) {
  const { rows } = await db.query(
    `UPDATE interview_sessions SET handoff_reconciled_at = now()
      WHERE session_id IN (
        SELECT session_id FROM interview_sessions
         WHERE handoff_review_id IS NOT NULL AND handoff_revoked_at IS NULL AND refunded_at IS NULL AND finalized_at IS NULL
           AND started_at < now() - interval '2 minutes' AND started_at > now() - interval '${ENDED_AFTER}'
           AND (handoff_reconciled_at IS NULL OR handoff_reconciled_at < now() - ($2::int * interval '1 millisecond'))
         ORDER BY handoff_reconciled_at NULLS FIRST, started_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING user_id, session_id, session_kind, cv_studio_granted_at, handoff_granted_at, started_at`,
    [limit, intervalMs]
  );
  return rows;
}

/** Sessions that never got their kind (the process died between claim and lock) lose the link once the 5-minute retry window is over. */
async function closeRefs(db, sessionIds) {
  const { rowCount } = await db.query(
    `UPDATE interview_sessions SET handoff_review_id = NULL
      WHERE session_id = ANY($1::varchar[]) AND session_kind IS NULL AND handoff_review_id IS NOT NULL AND started_at < now() - interval '5 minutes'`,
    [sessionIds]
  );
  return rowCount;
}

/** Links of sessions that ended (finalized) or expired (older than 24 h): ids removed, kind and consent stamps kept; a focus row is stamped
 * `handoff_revoked_at` like a revocation (its CHECK needs the ids otherwise). Keeps the live set bounded. */
async function closeEnded(db) {
  const { rowCount } = await db.query(
    `UPDATE interview_sessions SET handoff_review_id = NULL, handoff_document_id = NULL, handoff_revoked_at = CASE WHEN session_kind = 'focus' THEN now() END
      WHERE handoff_review_id IS NOT NULL AND handoff_revoked_at IS NULL AND (finalized_at IS NOT NULL OR started_at <= now() - interval '${ENDED_AFTER}')`
  );
  return rowCount;
}

module.exports = { closeEnded, lockKind, markRevoked, revokeSessions, claimReconcileBatch, closeRefs };
