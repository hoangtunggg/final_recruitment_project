// The changes to server.js itself: studio routes mounted ahead of /:id, DELETE /:id clearing linked documents, consumer started.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { router, boot } = require("../src/server");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });

test("boot: starts the service, the publisher and the user.deleted consumer, in that order", async () => {
  const calls = [];
  const fake = (name) => () => ({ start: async () => { calls.push(name); } });
  let consumerArgs;
  const service = { pool: {}, logger: {}, start: async () => { calls.push("service"); } };
  await boot(service, {
    createEventPublisher: fake("publisher"),
    createEventConsumer: (args) => { consumerArgs = args; return { start: async () => { calls.push("consumer"); } }; },
  });
  assert.deepEqual(calls, ["service", "publisher", "consumer"]);
  assert.equal(typeof consumerArgs.handlers["user.deleted"], "function");
});

test("mounting: the studio router is registered before every /:id route (behind the JSON error handler)", () => {
  const [jsonErrors, main] = router(explode);
  assert.equal(jsonErrors.length, 4, "an arity-4 handler is the first layer: only then does Express hand it body-parser errors");
  const layers = main.stack;
  const studio = layers.findIndex((l) => !l.route && l.name === "router");
  const idRoutes = layers.map((l, i) => (l.route?.path.startsWith("/:id") ? i : -1)).filter((i) => i >= 0);
  assert.ok(studio >= 0, "studio router not mounted");
  assert.ok(idRoutes.length >= 3, `expected the /:id routes, found ${idRoutes.length}`);
  assert.ok(studio < Math.min(...idRoutes), "studio router must come before the /:id routes");
});

test("mounting: studio routes sit ahead of the /:id routes and keep their own auth", async () => {
  const app = await kit.startApp(router(explode));
  try {
    assert.equal((await app.call("GET", "/studio/documents")).status, 401);
    assert.equal((await app.call("GET", "/studio/documents", { as: kit.user("employer") })).status, 403);
    // internal studio routes use the service token, not a JWT
    assert.equal((await app.call("GET", `/internal/studio/consents/${kit.uuid()}`)).status, 401);
    assert.equal((await app.call("GET", "/internal/studio/consents/not-a-uuid", { internal: true })).status, 400);
    // a studio path is never read as a resume id
    assert.equal((await app.call("DELETE", "/studio/documents/not-a-uuid", { as: kit.user() })).body?.code, "document_not_found");
  } finally { await app.close(); }
});

test("DELETE /api/resumes/:id of another user is 404 and leaves linked documents alone", sql, async () => {
  const { setup } = require("../test-support/studio-fixture");
  const s = await setup();
  const full = await kit.startApp(router(s.pool));
  try {
    const a = kit.user(), b = kit.user();
    await s.grant(a);
    const resumeId = await kit.insertResume(s.pool, a.id);
    const doc = (await s.create(a, { source_resume_id: resumeId })).body.data;
    assert.equal((await full.call("DELETE", `/${resumeId}`, { as: b })).status, 404);
    assert.equal((await s.app.call("GET", `/studio/documents/${doc.id}`, { as: a })).status, 200);
  } finally { await full.close(); await s.close(); }
});
