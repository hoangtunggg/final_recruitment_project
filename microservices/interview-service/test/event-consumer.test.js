// The single event consumer of interview-service and the job.* handlers (DB only, never throw).
const test = require("node:test");
const assert = require("node:assert/strict");

process.env.JWT_SECRET = "y".repeat(40);
const { createInterviewConsumer, buildHandlers, handlerModules } = require("../src/event-consumer");
const { jobEventHandlers } = require("../src/cv-studio/job-events");
const { handoffEventHandlers } = require("../src/cv-studio/handoff-events");

const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const job = (over = {}) => ({
  id: ID, title: "Backend Engineer", description: "Build APIs for the platform team and more.", requirements: "Node.js, three years",
  responsibilities: "Own it", skills: "node", status: "active", approvalStatus: "approved", updatedAt: "2026-01-01T00:00:00.000Z", ...over,
});
const event = (type, payload, over = {}) => ({ id: "e1", type, source: "job-service", aggregateId: payload?.id ?? payload?.jobId, payload, ...over });
function recorder() {
  const calls = [];
  const store = {
    applyJobEvent: async (client, facts) => { calls.push(["apply", facts]); return "inserted"; },
    deleteRow: async (client, id) => { calls.push(["delete", id]); return true; },
  };
  return { calls, handlers: jobEventHandlers({ store, peekVersion: () => "v-seen" }) };
}

test("one consumer named interview-service carrying the job and handoff handlers", () => {
  const seen = [];
  const consumer = createInterviewConsumer({
    pool: {}, logger: {}, createEventConsumer: (options) => { seen.push(options); return { start() {}, stop() {} }; },
  });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].service, "interview-service");
  for (const type of ["job.created", "job.updated", "job.deleted"]) assert.equal(typeof seen[0].handlers[type], "function", type);
  assert.equal(typeof seen[0].handlers["cv_studio.consent_revoked"], "function");
  assert.equal(typeof consumer.start, "function");
  assert.equal(handlerModules({}).length, 2);
});

test("a duplicate handler type is a startup error", () => {
  assert.throws(() => buildHandlers([{ "job.created": () => {} }, { "job.created": () => {} }]), /duplicate event handler: job\.created/);
  assert.deepEqual(Object.keys(buildHandlers([{ a: () => {} }, { b: () => {} }])), ["a", "b"]);
});

test("boot starts the service, then the consumer", async () => {
  const { boot } = require("../src/server");
  const order = [];
  const service = { pool: {}, logger: {}, start: async () => { order.push("service"); } };
  await boot(service, { createEventConsumer: () => ({ start: async () => { order.push("consumer"); }, stop() {} }) });
  assert.deepEqual(order, ["service", "consumer"]);
});

const CLIENT = { query: async () => ({ rows: [] }) }; // a transaction client (the handlers use savepoints)
test("created / updated hand facts (with the cached extractor version) to the store; deleted removes the row", async () => {
  const { calls, handlers } = recorder();
  await handlers["job.created"](CLIENT, event("job.created", job()));
  await handlers["job.updated"](CLIENT, event("job.updated", job({ title: "Other" })));
  await handlers["job.deleted"](CLIENT, event("job.deleted", { jobId: ID }));
  assert.deepEqual(calls.map((c) => c[0]), ["apply", "apply", "delete"]);
  assert.equal(calls[0][1].jobId, ID);
  assert.equal(calls[0][1].version, "v-seen");
  assert.equal(calls[0][1].usable, true);
  assert.notEqual(calls[0][1].hash, calls[1][1].hash);
  assert.equal(calls[2][1], ID);
});

test("handlers never fetch, and ignore bad input without throwing", async (t) => {
  const original = global.fetch;
  global.fetch = () => { throw new Error("handlers must not do network I/O"); };
  t.after(() => { global.fetch = original; });
  const { calls, handlers } = recorder();
  const bad = [
    event("job.created", job(), { source: "someone-else" }),
    event("job.created", job({ id: "not-a-uuid" })),
    event("job.created", job(), { aggregateId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }),
    event("job.updated", job({ updatedAt: "garbage" })),
    event("job.updated", job({ updatedAt: undefined })),
    event("job.created", null),
    event("job.created", "text"),
    event("job.deleted", { jobId: "nope" }),
    event("job.deleted", null),
    event("job.deleted", { jobId: ID }, { source: "x" }),
  ];
  for (const e of bad) for (const type of ["job.created", "job.updated", "job.deleted"]) {
    await assert.doesNotReject(handlers[type]({}, { ...e, type }));
  }
  assert.deepEqual(calls.filter((c) => c[0] === "apply"), []);
  assert.equal(calls.filter((c) => c[0] === "delete").length, 0);
});

// cv_studio.consent_revoked (phase 09): DB only, never throws, savepoint retry once then skip.
const revoked = (over = {}, payload = {}) => ({
  id: "e2", type: "cv_studio.consent_revoked", source: "resume-service", aggregateId: ID,
  payload: { userId: ID, purposes: ["interview_handoff"], revokedAt: "2026-12-01T10:00:00.000Z", ...payload }, ...over,
});
function revokeRecorder(failures = 0) {
  const calls = [];
  const statements = [];
  let left = failures;
  const client = { query: async (text) => { statements.push(String(text).split(" ")[0]); return { rows: [] }; } };
  const store = { markRevoked: async (c, args) => { calls.push(args); if (left > 0) { left -= 1; throw Object.assign(new Error("boom quoting secret"), { code: "40P01" }); } return 1; } };
  const logged = [];
  const logger = { warn: (o) => logged.push(o), error: (o) => logged.push(o) };
  return { calls, statements, client, logged, handler: handoffEventHandlers({ store, logger })["cv_studio.consent_revoked"] };
}

test("consent_revoked marks the user's sessions for either purpose, with the event's time", async (t) => {
  const original = global.fetch;
  global.fetch = () => { throw new Error("handlers must not do network I/O"); };
  t.after(() => { global.fetch = original; });
  for (const purposes of [["interview_handoff"], ["cv_studio"], ["cv_studio", "interview_handoff"]]) {
    const r = revokeRecorder();
    await r.handler(r.client, revoked({}, { purposes }));
    assert.deepEqual(r.calls, [{ userId: ID, revokedAt: "2026-12-01T10:00:00.000Z" }], purposes.join());
  }
});

test("consent_revoked ignores bad events and never throws", async () => {
  const bad = [
    revoked({ source: "someone-else" }), revoked({}, { userId: "nope" }), revoked({}, { purposes: "interview_handoff" }), revoked({}, { purposes: ["other"] }),
    revoked({}, { purposes: [] }), revoked({}, { revokedAt: "garbage" }), revoked({}, { revokedAt: undefined }), revoked({ payload: null }), revoked({ payload: "text" }), null, undefined,
  ];
  for (const e of bad) {
    const r = revokeRecorder();
    await assert.doesNotReject(r.handler(r.client, e));
    assert.deepEqual(r.calls, [], JSON.stringify(e));
  }
});

test("consent_revoked retries a database error once inside a savepoint, then skips and logs codes only", async () => {
  const once = revokeRecorder(1);
  await once.handler(once.client, revoked());
  assert.equal(once.calls.length, 2);
  assert.deepEqual(once.statements, ["SAVEPOINT", "ROLLBACK", "SAVEPOINT", "RELEASE"]);
  const twice = revokeRecorder(5);
  await assert.doesNotReject(twice.handler(twice.client, revoked()));
  assert.equal(twice.calls.length, 2, "one retry only");
  assert.ok(!JSON.stringify(twice.logged).includes("secret"));
  assert.equal(twice.logged.at(-1).code, "40P01");
});
