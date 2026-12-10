// job.created / job.updated / job.deleted handlers of interview-service's consumer. DB only: a handler runs inside the
// consumer transaction (5 s query timeout) and must never throw, or the message stays in the PEL for good.
const { isUuid } = require("@jobportal/service-kit");
const store = require("./jd-extraction-store");
const { jobFacts } = require("./job-content");
const { peekJdExtractorVersion } = require("./ai-json-client");

const SOURCE = "job-service";
const sameId = (event, id) => !event.aggregateId || String(event.aggregateId).toLowerCase() === String(id).toLowerCase();

function jobEventHandlers({ store: jdStore = store, peekVersion = peekJdExtractorVersion, logger } = {}) {
  // Reading the event never throws: a bad one is skipped and only its type is logged (no payload, no message). A database
  // error is NOT swallowed: it must roll the consumer's transaction back so the event is retried.
  const skip = (type, error) => logger?.warn?.({ event: "job_event_skipped", eventType: type, error: error?.name }, "job event skipped");
  const upsert = (type) => async (client, event) => {
    let facts = null;
    try {
      const payload = event?.payload;
      if (event?.source !== SOURCE || !payload || typeof payload !== "object" || !isUuid(payload.id) || !sameId(event, payload.id)) return;
      const read = jobFacts(payload);
      if (read.updatedAt) facts = { ...read, version: peekVersion() };
    } catch (error) { skip(type, error); return; }
    if (facts) await jdStore.applyJobEvent(client, facts);
  };
  const remove = async (client, event) => {
    let id = null;
    try {
      const candidate = event?.payload?.jobId;
      if (event?.source === SOURCE && isUuid(candidate) && sameId(event, candidate)) id = candidate;
    } catch (error) { skip("job.deleted", error); return; }
    if (id) await jdStore.deleteRow(client, id);
  };
  return { "job.created": upsert("job.created"), "job.updated": upsert("job.updated"), "job.deleted": remove };
}

module.exports = { jobEventHandlers };
