// L4: job events never throw and never reach the database with a date Postgres would reject; a bad event is skipped and
// only its type is logged.
const test = require("node:test");
const assert = require("node:assert/strict");
const { jobEventHandlers } = require("../src/cv-studio/job-events");
const { jobFacts } = require("../src/cv-studio/job-content");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const job = (over = {}) => ({
  id: ID, title: "Backend Engineer", description: "Build APIs for the platform team and more.", requirements: "Node.js, three years",
  skills: "node", status: "active", approvalStatus: "approved", updatedAt: "2026-01-01T00:00:00.000Z", ...over,
});
const CLIENT = { query: async () => ({ rows: [] }) };
const event = (payload) => ({ id: "e1", type: "job.updated", source: "job-service", aggregateId: ID, payload });
function setup() {
  const calls = [];
  const logs = [];
  const store = { applyJobEvent: async (_c, facts) => { calls.push(facts); return "inserted"; }, deleteRow: async () => true };
  const logger = { warn: (...args) => logs.push(args), error: (...args) => logs.push(args) };
  return { calls, logs, handlers: jobEventHandlers({ store, peekVersion: () => "v1", logger }) };
}

test("updatedAt: only 4-digit years Postgres accepts; extended, negative and year-0 dates are skipped without throwing", async () => {
  const { calls, handlers } = setup();
  for (const updatedAt of ["+010000-01-01T00:00:00Z", "-000001-01-01T00:00:00Z", "0000-01-01T00:00:00Z", "9999-12-31T23:59:59-05:00", "0001-01-01T00:00:00+05:00"]) {
    await handlers["job.updated"](CLIENT, event(job({ updatedAt })));
    assert.equal(calls.length, 0, updatedAt);
    assert.equal(jobFacts(job({ updatedAt })).updatedAt, null, updatedAt);
  }
  for (const updatedAt of ["0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "2026-01-01T00:00:00.000Z"]) {
    assert.equal(jobFacts(job({ updatedAt })).updatedAt, new Date(updatedAt).toISOString(), updatedAt);
  }
  await handlers["job.updated"](CLIENT, event(job()));
  assert.equal(calls.length, 1);
});

test("a handler never throws on a malformed event; it logs the event type only", async () => {
  const { calls, logs, handlers } = setup();
  const secret = "SECRET-JOB-TEXT";
  const hostile = { type: "job.created", get source() { throw new Error(secret); } };
  await assert.doesNotReject(handlers["job.created"](CLIENT, hostile));
  await assert.doesNotReject(handlers["job.deleted"](CLIENT, { type: "job.deleted", get payload() { throw new Error(secret); } }));
  for (const bad of [null, undefined, 5, "x", {}, { source: "job-service", payload: [] }, { source: "job-service", payload: { id: ID, updatedAt: {} } }]) {
    await assert.doesNotReject(handlers["job.updated"](CLIENT, bad));
  }
  assert.equal(calls.length, 0);
  assert.equal(logs.length, 2);
  assert.ok(!JSON.stringify(logs).includes(secret), "no message or payload in the log");
  assert.ok(JSON.stringify(logs).includes("job.created") && JSON.stringify(logs).includes("job.deleted"));
});
