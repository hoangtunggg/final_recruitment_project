// L-new-2: the shared consumer never redelivers a failed message (it reads only new ones), so a job event handler must not
// throw on a database error: it retries once in-process (inside a savepoint, the consumer's transaction stays usable), then
// logs the error type only and skips the event. The on-demand path (POST /jd, the worker) recovers the row.
const test = require("node:test");
const assert = require("node:assert/strict");
const { jobEventHandlers } = require("../src/cv-studio/job-events");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SECRET = "SECRET-JOB-TEXT";
const job = (id = ID) => ({
  id, title: "Backend Engineer", description: "Build APIs for the platform team and more.", requirements: "Node.js, three years",
  skills: "node", status: "active", approvalStatus: "approved", updatedAt: "2026-01-01T00:00:00.000Z",
});
const event = (type, payload) => ({ id: "e1", type, source: "job-service", aggregateId: payload.id || payload.jobId, payload });
const dbError = () => Object.assign(new Error(`relation broke near ${SECRET}`), { name: "DbError", code: "57P01" });

function setup(failures) {
  const sql = [];
  const logs = [];
  const applied = [];
  let remaining = failures;
  const client = { query: async (text) => { sql.push(text); return { rows: [] }; } };
  const store = {
    applyJobEvent: async (_c, facts) => { if (remaining-- > 0) throw dbError(); applied.push(facts.jobId); return "inserted"; },
    deleteRow: async () => { if (remaining-- > 0) throw dbError(); applied.push("deleted"); return true; },
  };
  const logger = { warn: (...args) => logs.push(args), error: (...args) => logs.push(args) };
  return { sql, logs, applied, client, handlers: jobEventHandlers({ store, peekVersion: () => "v1", logger }) };
}

test("one transient database error: the handler retries once in a savepoint and the event is applied", async () => {
  const { sql, logs, applied, client, handlers } = setup(1);
  await handlers["job.updated"](client, event("job.updated", job()));
  assert.deepEqual(applied, [ID]);
  assert.deepEqual(sql, ["SAVEPOINT job_event", "ROLLBACK TO SAVEPOINT job_event", "SAVEPOINT job_event", "RELEASE SAVEPOINT job_event"]);
  assert.equal(logs.length, 0, "a recovered error is not logged as a failure");
});

test("a persistent database error never throws: the event is skipped, only the type is logged, the next event is processed", async () => {
  for (const [type, payload] of [["job.created", job()], ["job.updated", job()], ["job.deleted", { jobId: ID }]]) {
    const { logs, applied, client, handlers } = setup(2);
    await assert.doesNotReject(handlers[type](client, event(type, payload)), type);
    assert.deepEqual(applied, [], type);
    assert.equal(logs.length, 1, type);
    const logged = JSON.stringify(logs);
    assert.ok(logged.includes(type) && logged.includes("DbError") && logged.includes("57P01"), "event type and error type");
    assert.ok(!logged.includes(SECRET), "no error message or payload in the log");
    await handlers["job.updated"](client, event("job.updated", job())); // failures used up: the next event goes through
    assert.deepEqual(applied, [ID], type);
  }
});

test("a dead connection (savepoint statements fail too) still does not throw", async () => {
  const logs = [];
  const gone = { query: async () => { throw dbError(); } };
  const store = { applyJobEvent: async () => { throw dbError(); }, deleteRow: async () => { throw dbError(); } };
  const handlers = jobEventHandlers({ store, peekVersion: () => "v1", logger: { warn: (...a) => logs.push(a), error: (...a) => logs.push(a) } });
  await assert.doesNotReject(handlers["job.created"](gone, event("job.created", job())));
  await assert.doesNotReject(handlers["job.deleted"](gone, event("job.deleted", { jobId: ID })));
  assert.equal(logs.length, 2);
  assert.ok(!JSON.stringify(logs).includes(SECRET));
});

const skip = !process.env.TEST_DATABASE_URL;
test("on Postgres: a failing statement in the consumer's transaction does not poison it; the next event is committed", { skip }, async (t) => {
  const { createTestSchema } = require("../test-support/pg-schema");
  const { withTransaction } = require("@jobportal/service-kit");
  const store = require("../src/cv-studio/jd-extraction-store");
  const schema = await createTestSchema(process.env.TEST_DATABASE_URL);
  t.after(() => schema.drop());
  const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const logs = [];
  const logger = { warn: (...a) => logs.push(a), error: (...a) => logs.push(a) };
  const ids = async () => (await schema.pool.query("SELECT job_id FROM job_skill_extractions ORDER BY job_id")).rows.map((r) => r.job_id);
  const flaky = (failures) => {
    let left = failures;
    return { ...store, applyJobEvent: async (client, facts) => { if (facts.jobId === ID && left-- > 0) await client.query("SELECT 1/0"); return store.applyJobEvent(client, facts); } };
  };

  await t.test("one failure: retried, the row is written", async () => {
    const handlers = jobEventHandlers({ store: flaky(1), peekVersion: () => null, logger });
    await withTransaction(schema.pool, (client) => handlers["job.created"](client, event("job.created", job())));
    assert.deepEqual(await ids(), [ID]);
  });

  await t.test("persistent failure: the first event is skipped, the second one in the same transaction is committed", async () => {
    await schema.pool.query("DELETE FROM job_skill_extractions");
    const handlers = jobEventHandlers({ store: flaky(2), peekVersion: () => null, logger });
    await withTransaction(schema.pool, async (client) => {
      await handlers["job.created"](client, event("job.created", job()));
      await handlers["job.created"](client, event("job.created", job(other)));
      await client.query("INSERT INTO processed_events(event_id, event_type) VALUES ('11111111-1111-4111-8111-111111111111', 'job.created')");
    });
    assert.deepEqual(await ids(), [other]);
    assert.equal((await schema.pool.query("SELECT 1 FROM processed_events")).rowCount, 1, "the consumer could still mark the event processed");
  });
});
