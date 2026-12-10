// job.created / job.updated / job.deleted handlers of interview-service's consumer. DB only: a handler runs inside the
// consumer transaction (5 s query timeout) and must never throw, or the message stays in the PEL for good.
const { isUuid } = require("@jobportal/service-kit");
const store = require("./jd-extraction-store");
const { jobFacts } = require("./job-content");
const { peekJdExtractorVersion } = require("./ai-json-client");

const SOURCE = "job-service";
const sameId = (event, id) => !event.aggregateId || String(event.aggregateId).toLowerCase() === String(id).toLowerCase();

function jobEventHandlers({ store: jdStore = store, peekVersion = peekJdExtractorVersion } = {}) {
  const upsert = async (client, event) => {
    const payload = event?.payload;
    if (event?.source !== SOURCE || !payload || typeof payload !== "object" || !isUuid(payload.id) || !sameId(event, payload.id)) return;
    const facts = jobFacts(payload);
    if (!facts.updatedAt) return;
    await jdStore.applyJobEvent(client, { ...facts, version: peekVersion() });
  };
  const remove = async (client, event) => {
    const id = event?.payload?.jobId;
    if (event?.source !== SOURCE || !isUuid(id) || !sameId(event, id)) return;
    await jdStore.deleteRow(client, id);
  };
  return { "job.created": upsert, "job.updated": upsert, "job.deleted": remove };
}

module.exports = { jobEventHandlers };
