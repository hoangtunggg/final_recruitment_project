// job.created / job.updated / job.deleted handlers of interview-service's consumer. DB only: a handler runs inside the
// consumer transaction (5 s query timeout) and must never throw: the shared consumer reads only new messages and never
// redelivers a failed one, so a throw would only lose the event (and leave it in the PEL). A database error is retried once
// in-process inside a savepoint (the transaction stays usable), then skipped and logged by type; POST /jd and the worker recover.
const { isUuid } = require("@jobportal/service-kit");
const store = require("./jd-extraction-store");
const { jobFacts } = require("./job-content");
const { peekJdExtractorVersion } = require("./ai-json-client");

const SOURCE = "job-service";
const sameId = (event, id) => !event.aggregateId || String(event.aggregateId).toLowerCase() === String(id).toLowerCase();

function jobEventHandlers({ store: jdStore = store, peekVersion = peekJdExtractorVersion, logger } = {}) {
  // Reading the event never throws: a bad one is skipped and only its type is logged (no payload, no message).
  const skip = (type, error) => logger?.warn?.({ event: "job_event_skipped", eventType: type, error: error?.name }, "job event skipped");
  // The write: two tries, each in a savepoint so a failed statement does not abort the consumer's transaction. Logs the error
  // type and code only (a database message can quote job text).
  async function write(client, type, work) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await client.query("SAVEPOINT job_event");
        await work();
        await client.query("RELEASE SAVEPOINT job_event");
        return;
      } catch (error) {
        try { await client.query("ROLLBACK TO SAVEPOINT job_event"); } catch { /* the connection is gone: nothing to roll back */ }
        if (attempt === 2) logger?.error?.({ event: "job_event_db_error", eventType: type, error: error?.name, code: error?.code }, "job event not applied");
      }
    }
  }
  const upsert = (type) => async (client, event) => {
    let facts = null;
    try {
      const payload = event?.payload;
      if (event?.source !== SOURCE || !payload || typeof payload !== "object" || !isUuid(payload.id) || !sameId(event, payload.id)) return;
      const read = jobFacts(payload);
      if (read.updatedAt) facts = { ...read, version: peekVersion() };
    } catch (error) { skip(type, error); return; }
    if (facts) await write(client, type, () => jdStore.applyJobEvent(client, facts));
  };
  const remove = async (client, event) => {
    let id = null;
    try {
      const candidate = event?.payload?.jobId;
      if (event?.source === SOURCE && isUuid(candidate) && sameId(event, candidate)) id = candidate;
    } catch (error) { skip("job.deleted", error); return; }
    if (id) await write(client, "job.deleted", () => jdStore.deleteRow(client, id));
  };
  return { "job.created": upsert("job.created"), "job.updated": upsert("job.updated"), "job.deleted": remove };
}

module.exports = { jobEventHandlers };
