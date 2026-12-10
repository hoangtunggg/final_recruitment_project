// Periodic reconciliation of the review links of interview sessions: catches what the cv_studio.consent_revoked event missed
// (lost event, user.deleted, a re-grant between check and lock, a notice-version bump). Runs in every flag state (privacy: it only
// REMOVES links), never throws, one run at a time. Started by boot(); INTERVIEW_HANDOFF_RECONCILE_MS (default 10 min, 0 = off) and
// INTERVIEW_HANDOFF_RECONCILE_BATCH (default 50). Several replicas are fine: the batch is claimed with SKIP LOCKED.
const handoffStore = require("./handoff-store");
const resumeClient = require("./resume-client");

const num = (value, fallback) => (Number.isFinite(Number(value)) && value !== "" && value !== undefined ? Number(value) : fallback);
const sameInstant = (stored, current) => new Date(stored).getTime() === Date.parse(current);

// A focus session stays linked only while both consents are still the ones it was started with (ms precision on both sides).
function outOfConsent(row, consents) {
  const { cv_studio: cv, interview_handoff: handoff } = consents;
  if (!cv.granted || !handoff.granted) return true;
  return row.session_kind === "focus" && !(sameInstant(row.cv_studio_granted_at, cv.granted_at) && sameInstant(row.handoff_granted_at, handoff.granted_at));
}

function createHandoffReconciler({ pool, logger, deps = {} }) {
  const store = deps.store || handoffStore;
  const getConsents = deps.getConsents || resumeClient.getConsents;
  const intervalMs = deps.intervalMs ?? num(process.env.INTERVIEW_HANDOFF_RECONCILE_MS, 600000);
  const limit = deps.batch ?? num(process.env.INTERVIEW_HANDOFF_RECONCILE_BATCH, 50);
  let timer = null;
  let running = null;

  async function pass() {
    const rows = await store.claimReconcileBatch(pool, { limit, intervalMs });
    if (!rows.length) return "idle";
    const out = { checked: rows.length, revoked: 0, closed: 0, skipped: 0 };
    const byUser = new Map();
    for (const row of rows) byUser.set(row.user_id, [...(byUser.get(row.user_id) || []), row]);
    for (const [userId, list] of byUser) {
      let consents;
      try { consents = await getConsents(userId, { log: logger }); } catch { out.skipped += list.length; continue; } // retried next interval
      const revoke = list.filter((row) => outOfConsent(row, consents)).map((row) => row.session_id);
      const close = list.filter((row) => row.session_kind === null && !revoke.includes(row.session_id)).map((row) => row.session_id);
      if (revoke.length) out.revoked += await store.revokeSessions(pool, revoke);
      if (close.length) out.closed += await store.closeRefs(pool, close);
    }
    logger?.info?.({ event: "handoff_reconciled", ...out });
    return out;
  }

  function runOnce() {
    if (!(intervalMs > 0)) return Promise.resolve("disabled");
    if (!running) {
      // Codes only: no ids, no review content, no message text.
      running = pass().catch((error) => {
        logger?.error?.({ event: "handoff_reconcile_failed", error: error?.name, code: error?.code });
        return { checked: 0, revoked: 0, closed: 0, skipped: 0, failed: true };
      }).finally(() => { running = null; });
    }
    return running;
  }

  return {
    runOnce,
    start() { if (!timer && intervalMs > 0) { timer = setInterval(runOnce, intervalMs); timer.unref?.(); } },
    async stop() { clearInterval(timer); timer = null; await running; },
  };
}

module.exports = { createHandoffReconciler };
