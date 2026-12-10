// The handoff reconciler without a database: a fake store records what it is asked, getConsents is stubbed.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createHandoffReconciler } = require("../src/cv-studio/handoff-reconciler");

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const T1 = new Date("2026-12-01T10:00:00.123Z");
const T2 = new Date("2026-12-01T10:05:00.456Z");
const consents = (over = {}) => ({
  cv_studio: { granted: true, notice_version: "v1", granted_at: T1.toISOString() },
  interview_handoff: { granted: true, notice_version: "h1", granted_at: T2.toISOString() }, ...over,
});
const row = (id, over = {}) => ({ user_id: U1, session_id: id, session_kind: "focus", cv_studio_granted_at: T1, handoff_granted_at: T2, started_at: new Date(), ...over });

function setup({ rows = [], answers = () => consents(), intervalMs = 600000, claimError = null } = {}) {
  const calls = { claim: [], revoke: [], close: [], consents: [] };
  const store = {
    claimReconcileBatch: async (_db, args) => { calls.claim.push(args); if (claimError) throw claimError; return rows; },
    revokeSessions: async (_db, ids) => { calls.revoke.push(ids); return ids.length; },
    closeRefs: async (_db, ids) => { calls.close.push(ids); return ids.length; },
    closeEnded: async () => 0,
  };
  const logs = [];
  const logger = { info: (...a) => logs.push(a), warn: (...a) => logs.push(a), error: (...a) => logs.push(a) };
  const getConsents = async (userId) => { calls.consents.push(userId); return answers(userId); };
  return { calls, logs, reconciler: createHandoffReconciler({ pool: {}, logger, deps: { store, getConsents, intervalMs, batch: 7 } }) };
}

test("interval 0 is off: runOnce answers 'disabled' and start schedules nothing", async () => {
  const { reconciler, calls } = setup({ intervalMs: 0 });
  assert.equal(await reconciler.runOnce(), "disabled");
  reconciler.start();
  await reconciler.stop();
  assert.equal(calls.claim.length, 0);
});

test("nothing to check is 'idle'; the batch size and interval reach the store", async () => {
  const { reconciler, calls } = setup();
  assert.equal(await reconciler.runOnce(), "idle");
  assert.deepEqual(calls.claim, [{ limit: 7, intervalMs: 600000 }]);
});

test("consents unchanged: nothing revoked or closed; one consents call per user", async () => {
  const { reconciler, calls } = setup({ rows: [row("a"), row("b"), row("c", { user_id: U2 })] });
  assert.deepEqual(await reconciler.runOnce(), { checked: 3, revoked: 0, closed: 0, skipped: 0 });
  assert.deepEqual(calls.consents.sort(), [U1, U2]);
  assert.equal(calls.revoke.length + calls.close.length, 0);
});

test("a purpose not granted (revoked, or the notice version bumped) revokes every row of that user", async () => {
  const off = (key) => consents({ [key]: { granted: false, notice_version: null, granted_at: null } });
  for (const key of ["cv_studio", "interview_handoff"]) {
    const { reconciler, calls } = setup({ rows: [row("a"), row("b", { session_kind: null }), row("c", { user_id: U2 })], answers: (u) => (u === U1 ? off(key) : consents()) });
    assert.deepEqual(await reconciler.runOnce(), { checked: 3, revoked: 2, closed: 0, skipped: 0 });
    assert.deepEqual(calls.revoke, [["a", "b"]]);
  }
});

test("a re-grant (new granted_at, compared in ms) revokes a focus session", async () => {
  const regrant = consents({ interview_handoff: { granted: true, notice_version: "h1", granted_at: "2026-12-02T00:00:00.000Z" } });
  const { reconciler, calls } = setup({ rows: [row("a")], answers: () => regrant });
  assert.equal((await reconciler.runOnce()).revoked, 1);
  assert.deepEqual(calls.revoke, [["a"]]);
});

test("a session never locked (kind NULL) with consents intact has its link closed; the store decides by age", async () => {
  const { reconciler, calls } = setup({ rows: [row("a", { session_kind: null, cv_studio_granted_at: null, handoff_granted_at: null })] });
  assert.deepEqual(await reconciler.runOnce(), { checked: 1, revoked: 0, closed: 1, skipped: 0 });
  assert.deepEqual(calls.close, [["a"]]);
});

test("resume-service unavailable: the user's rows are skipped, nothing is marked", async () => {
  const { reconciler, calls } = setup({ rows: [row("a"), row("b")], answers: () => { throw new Error("down"); } });
  assert.deepEqual(await reconciler.runOnce(), { checked: 2, revoked: 0, closed: 0, skipped: 2 });
  assert.equal(calls.revoke.length + calls.close.length, 0);
});

test("never throws: a store error is logged by name only and runOnce resolves", async () => {
  const boom = Object.assign(new Error("secret-detail"), { code: "57P01" });
  const { reconciler, logs } = setup({ claimError: boom });
  await assert.doesNotReject(reconciler.runOnce());
  assert.ok(logs.length > 0);
  assert.ok(!JSON.stringify(logs).includes("secret-detail"));
});

test("one run at a time: a second runOnce while one is running shares it", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { reconciler, calls } = setup({ answers: () => consents() });
  const slow = createHandoffReconciler({ pool: {}, logger: {}, deps: { store: { claimReconcileBatch: async () => { calls.claim.push(1); await gate; return []; }, revokeSessions: async () => 0, closeRefs: async () => 0, closeEnded: async () => 0 }, getConsents: async () => consents(), intervalMs: 1000 } });
  const first = slow.runOnce();
  const second = slow.runOnce();
  release();
  assert.deepEqual(await Promise.all([first, second]), ["idle", "idle"]);
  assert.equal(calls.claim.length, 1);
  assert.ok(reconciler);
});

test("boot starts the reconciler last, in every flag state", async () => {
  const { boot } = require("../src/server");
  const order = [];
  const service = { pool: {}, logger: {}, start: async () => order.push("service") };
  await boot(service, {
    createEventConsumer: () => ({ start: async () => order.push("consumer"), stop: async () => {} }),
    createJdWorker: () => ({ start: () => order.push("worker"), stop: async () => {} }),
    createHandoffReconciler: () => ({ start: () => order.push("reconciler"), stop: async () => {} }),
  });
  assert.deepEqual(order, ["service", "consumer", "worker", "reconciler"]);
});
