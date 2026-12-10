// In-memory twin of session-store.js + cv-studio/handoff-store.js (same functions, same results; the pool argument is ignored).
// `rows` (Map by session id) is open for asserts. The table-driven cases in test/cv-studio-handoff-store.test.js run on both.
const RETRY_MS = 5 * 60 * 1000;

function createFakeSessionStore({ limit = 3, now = () => new Date() } = {}) {
  const rows = new Map();
  const live = (row) => !row.refunded_at;
  const dayStart = () => { const d = now(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
  const usedToday = async (_db, userId) => [...rows.values()].filter((r) => r.user_id === userId && live(r) && r.started_at >= dayStart()).length;
  const blank = (a, kind, reviewId) => ({
    session_id: a.sessionId, user_id: a.userId, track: a.track ?? null, level: a.level ?? null, job_id: a.jobId ?? null, job_title: a.jobTitle ?? null,
    started_at: now(), finalized_at: null, session_kind: kind, handoff_review_id: reviewId, handoff_document_id: null,
    cv_studio_notice_version: null, cv_studio_granted_at: null, handoff_notice_version: null, handoff_granted_at: null,
    handoff_revoked_at: null, handoff_reconciled_at: null, refunded_at: null,
  });

  async function claimSession(_db, a) {
    const on = Boolean(a.handoff?.on);
    const reviewId = on ? a.handoff.reviewId ?? null : null;
    const row = rows.get(a.sessionId);
    if (!row) {
      if (await usedToday(null, a.userId) >= limit) return { status: "quota" };
      const created = blank(a, on ? (reviewId ? null : "none") : null, reviewId);
      rows.set(a.sessionId, created);
      return { status: "new", kind: created.session_kind };
    }
    if (row.user_id !== a.userId) return { status: "forbidden" };
    const retryable = !row.finalized_at && now() - row.started_at < RETRY_MS;
    if (live(row) && !retryable) return { status: "reused" };
    if (on) {
      const kind = row.session_kind ?? (row.handoff_review_id ? "pending" : "none");
      const wanted = reviewId ? "focus" : "none";
      if (wanted === "focus" && row.handoff_revoked_at) return { status: "revoked" };
      if ((kind === "none" && wanted !== "none") || (kind !== "none" && (wanted === "none" || row.handoff_review_id !== reviewId))) return { status: "mismatch" };
    }
    if (live(row)) return { status: "retry", kind: row.session_kind };
    if (await usedToday(null, a.userId) >= limit) return { status: "quota" };
    Object.assign(row, { refunded_at: null, started_at: now() });
    if (!on) Object.assign(row, blank({ sessionId: row.session_id, userId: row.user_id }, null, null), { started_at: row.started_at, track: row.track, level: row.level, job_id: row.job_id, job_title: row.job_title });
    return { status: "new", kind: row.session_kind };
  }

  const ownsSession = async (_db, sessionId, userId) => typeof sessionId === "string" && rows.get(sessionId)?.user_id === userId && live(rows.get(sessionId));
  async function refundSession(_db, sessionId, userId) {
    const row = rows.get(sessionId);
    if (!row || row.user_id !== userId) return;
    if (row.session_kind === null) rows.delete(sessionId); else row.refunded_at = now();
  }

  async function lockKind(_db, { sessionId, userId, kind, reviewId = null, documentId = null, consents = null }) {
    const row = rows.get(sessionId);
    const fits = row && row.user_id === userId && live(row) && !row.handoff_revoked_at && row.handoff_review_id === reviewId && (row.session_kind === null || row.session_kind === kind);
    if (!fits) return { status: row?.handoff_revoked_at ? "revoked" : "mismatch" };
    const focus = kind === "focus";
    const c = focus ? consents : null;
    Object.assign(row, {
      session_kind: kind, handoff_review_id: focus ? row.handoff_review_id : null, handoff_document_id: focus ? documentId : null,
      cv_studio_notice_version: c?.cv_studio.notice_version ?? null, cv_studio_granted_at: c ? new Date(c.cv_studio.granted_at) : null,
      handoff_notice_version: c?.interview_handoff.notice_version ?? null, handoff_granted_at: c ? new Date(c.interview_handoff.granted_at) : null,
    });
    return { status: "ok", kind };
  }

  async function markRevoked(_db, { userId, revokedAt }) {
    let count = 0;
    for (const row of rows.values()) {
      if (row.user_id !== userId || row.handoff_revoked_at || !(row.handoff_review_id || row.session_kind === "focus") || row.started_at > new Date(revokedAt)) continue;
      Object.assign(row, { handoff_revoked_at: now(), handoff_review_id: null, handoff_document_id: null });
      count += 1;
    }
    return count;
  }

  async function closeEnded() {
    let count = 0;
    for (const row of rows.values()) {
      if (!row.handoff_review_id || row.handoff_revoked_at || !(row.finalized_at || now() - row.started_at >= 24 * 3600 * 1000)) continue;
      Object.assign(row, { handoff_review_id: null, handoff_document_id: null, handoff_revoked_at: row.session_kind === "focus" ? now() : null });
      count += 1;
    }
    return count;
  }

  const age = (sessionId, ms) => { rows.get(sessionId).started_at = new Date(now().getTime() - ms); };
  return { rows, usedToday, claimSession, ownsSession, refundSession, lockKind, markRevoked, closeEnded, age };
}

module.exports = { createFakeSessionStore };
