// cv_studio.consent_revoked handler (producer: resume-service, on a revoke of cv_studio / interview_handoff and on user.deleted).
// DB only, runs in every flag state (privacy), never throws: the shared consumer never redelivers a failed message. A database
// error is retried once in-process inside a savepoint (the consumer's transaction stays usable), then skipped and logged by
// type and code only; the periodic reconciliation removes what an event missed.
const { isUuid } = require("@jobportal/service-kit");
const handoffStore = require("./handoff-store");

const SOURCE = "resume-service";
const TYPE = "cv_studio.consent_revoked";
const PURPOSES = ["interview_handoff", "cv_studio"];

function handoffEventHandlers({ store = handoffStore, logger } = {}) {
  return {
    [TYPE]: async (client, event) => {
      let work = null;
      try {
        const payload = event?.payload;
        const time = Date.parse(payload?.revokedAt);
        if (event?.source === SOURCE && payload && isUuid(payload.userId) && Array.isArray(payload.purposes)
          && payload.purposes.some((p) => PURPOSES.includes(p)) && Number.isFinite(time)) {
          work = { userId: payload.userId, revokedAt: new Date(time).toISOString() };
        }
      } catch (error) { logger?.warn?.({ event: "handoff_event_skipped", eventType: TYPE, error: error?.name }, "handoff event skipped"); return; }
      if (!work) return;
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await client.query("SAVEPOINT handoff_event");
          await store.markRevoked(client, work);
          await client.query("RELEASE SAVEPOINT handoff_event");
          return;
        } catch (error) {
          try { await client.query("ROLLBACK TO SAVEPOINT handoff_event"); } catch { /* the connection is gone: nothing to roll back */ }
          if (attempt === 2) logger?.error?.({ event: "handoff_event_db_error", eventType: TYPE, error: error?.name, code: error?.code }, "handoff event not applied");
        }
      }
    },
  };
}

module.exports = { handoffEventHandlers };
