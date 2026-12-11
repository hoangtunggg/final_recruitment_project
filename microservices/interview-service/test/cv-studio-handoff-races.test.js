// Interview handoff races on REAL SQL (own schema, only with TEST_DATABASE_URL): real session / handoff stores behind the real /ai/start
// route, latched fake resume / ai services. The start of ai-service is "the AI call"; fake data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHandoffHarness, USER, REVIEW, OTHER_REVIEW, MARKER } = require("../test-support/handoff-harness");
const { waitFor } = require("../test-support/jd-sql-env");
const { createSchema, latch, deliverRevoked } = require("../test-support/handoff-sql-env");

const skip = !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set";

async function withSql(fn) {
  const schema = await createSchema();
  const h = await startHandoffHarness({ pool: schema.pool });
  try { await fn(h, schema.pool); } finally { await h.stop(); await schema.drop(); }
}
const body = (res) => res.json();
// The refund runs after the answer was relayed: wait until the quota shows it.
const usedBecomes = async (h, expected) => { await waitFor(async () => (await h.used()) === expected); return h.used(); };

test("R1 revocation between the check and the lock: 403, the row is gone, no AI call, quota free", { skip, timeout: 30000 }, async () => {
  await withSql(async (h, pool) => {
    const gate = latch();
    h.state.capsGate = gate.hold;
    const pending = h.startFixed("race-r1-session", { handoff_review_id: REVIEW });
    await gate.arrived;
    await deliverRevoked(pool);
    gate.release();
    const res = await pending;
    assert.equal(res.status, 403);
    assert.deepEqual((await body(res)).details, { reason: "revoked" });
    assert.equal(h.aiStarts().length, 0);
    assert.equal(await h.sqlRow("race-r1-session"), undefined);
    assert.equal(await h.used(), 0);
  });
});

test("R2 revocation after the lock: the AI call goes out once, the links are removed, a retry is 403", { skip, timeout: 30000 }, async () => {
  await withSql(async (h, pool) => {
    const gate = latch();
    h.state.startGate = gate.hold;
    const pending = h.startFixed("race-r2-session", { handoff_review_id: REVIEW });
    await gate.arrived;
    await deliverRevoked(pool, { purposes: ["cv_studio", "interview_handoff"] });
    gate.release();
    assert.equal((await pending).status, 200);
    const row = await h.sqlRow("race-r2-session");
    assert.equal(h.aiStarts().length, 1);
    assert.equal(row.session_kind, "focus");
    assert.equal(row.handoff_review_id, null);
    assert.equal(row.handoff_document_id, null);
    assert.ok(row.handoff_revoked_at);
    h.state.startGate = null;
    const retry = await h.startFixed("race-r2-session", { handoff_review_id: REVIEW });
    assert.equal(retry.status, 403);
    assert.equal(h.aiStarts().length, 1);
  });
});

test("R3 two concurrent starts with the same id: same review -> one charge, one focus row; other review -> exactly one 409", { skip, timeout: 30000 }, async () => {
  await withSql(async (h) => {
    const same = await Promise.all([1, 2].map(() => h.startFixed("race-r3-same", { handoff_review_id: REVIEW })));
    assert.deepEqual(same.map((r) => r.status), [200, 200]);
    assert.equal(await h.used(), 1);
    assert.equal((await h.sqlRow("race-r3-same")).session_kind, "focus");
    const other = await Promise.all([REVIEW, OTHER_REVIEW].map((id) => h.startFixed("race-r3-other", { handoff_review_id: id })));
    assert.deepEqual(other.map((r) => r.status).sort(), [200, 409]);
    const refused = await body(other.find((r) => r.status === 409));
    assert.equal(refused.code, "handoff_retry_mismatch");
    assert.equal(await h.used(), 2);
  });
});

test("R4 a plain start and a handoff start with the same id: one wins, the other is 409, one charge", { skip, timeout: 30000 }, async () => {
  await withSql(async (h) => {
    const res = await Promise.all([h.startFixed("race-r4-session", {}), h.startFixed("race-r4-session", { handoff_review_id: REVIEW })]);
    assert.deepEqual(res.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await h.used(), 1);
    const row = await h.sqlRow("race-r4-session");
    assert.ok(["none", "focus"].includes(row.session_kind));
    assert.equal(row.session_kind === "none", row.handoff_review_id === null);
  });
});

test("R5 refunded rows do not count: with 3 refunded sessions 3 more start, the 4th is 429", { skip, timeout: 30000 }, async () => {
  await withSql(async (h, pool) => {
    h.state.startAnswer = { status: 422, body: { detail: "invalid_handoff" } };
    for (const n of [1, 2, 3]) {
      assert.equal((await h.startFixed(`race-r5-refunded-${n}`, { handoff_review_id: REVIEW })).status, 422);
      assert.equal(await usedBecomes(h, 0), 0);
    }
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM interview_sessions WHERE refunded_at IS NOT NULL")).rows[0].n, 3);
    h.state.startAnswer = null;
    for (const n of [1, 2, 3]) assert.equal((await h.startFixed(`race-r5-live-${n}`)).status, 200);
    const over = await h.startFixed("race-r5-live-4");
    assert.equal(over.status, 429);
    assert.equal((await body(over)).code, "interview_quota_exceeded");
  });
});

test("R6 AI timeout after the lock: soft refund (row kept, kind locked), the event still marks it", { skip, timeout: 30000 }, async () => {
  await withSql(async (h, pool) => {
    const gate = latch();
    h.state.startGate = gate.hold;
    const res = await h.startFixed("race-r6-session", { handoff_review_id: REVIEW });
    assert.ok(res.status >= 500, `timeout answers 5xx, got ${res.status}`);
    gate.release();
    assert.equal(await usedBecomes(h, 0), 0);
    const row = await h.sqlRow("race-r6-session");
    assert.ok(row.refunded_at);
    assert.equal(row.session_kind, "focus");
    await deliverRevoked(pool);
    const after = await h.sqlRow("race-r6-session");
    assert.ok(after.handoff_revoked_at);
    assert.equal(after.handoff_review_id, null);
  });
});

test("R8 privacy: the skills of the review are in no row of any interview table and in no log", { skip, timeout: 30000 }, async () => {
  await withSql(async (h, pool) => {
    assert.equal((await h.startFixed("race-r8-session", { handoff_review_id: REVIEW })).status, 200);
    assert.ok(h.aiStarts()[0].raw.includes(MARKER), "the marker did travel to ai-service");
    const tables = (await pool.query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()")).rows;
    assert.ok(tables.length >= 2);
    for (const { table_name: name } of tables) {
      const dump = (await pool.query(`SELECT coalesce(string_agg(row_to_json(t)::text, ' '), '') AS dump FROM "${name}" t`)).rows[0].dump;
      assert.ok(!dump.includes(MARKER), `${name} holds review content`);
    }
    assert.ok(h.state.logs.length > 0 && h.state.logs.every((line) => !line.includes(MARKER)));
    assert.ok(USER);
  });
});
