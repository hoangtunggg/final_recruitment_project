// Reconciler fairness and bounded growth on REAL SQL (own schema, only with TEST_DATABASE_URL): oldest-checked first, every live link
// is reached, links of ended / expired / refunded sessions are not checked and are closed. Fake data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const handoffStore = require("../src/cv-studio/handoff-store");
const { createHandoffReconciler } = require("../src/cv-studio/handoff-reconciler");
const { createSchema, seed, CONSENTS } = require("../test-support/handoff-sql-env");

const skip = !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set";
const quiet = { info() {}, warn() {}, error() {} };

async function withSchema(fn) {
  const schema = await createSchema();
  const asked = [];
  const getConsents = async (userId) => { asked.push(userId); return CONSENTS; };
  const reconciler = (batch = 50) => createHandoffReconciler({ pool: schema.pool, logger: quiet, deps: { getConsents, intervalMs: 600000, batch } });
  const row = async (id) => (await schema.pool.query("SELECT * FROM interview_sessions WHERE session_id=$1", [id])).rows[0];
  try { await fn({ pool: schema.pool, reconciler, row, asked }); } finally { await schema.drop(); }
}

test("L3 the batch takes the least recently checked rows first, never-checked before checked", { skip }, async () => {
  await withSchema(async ({ pool }) => {
    const ids = [];
    for (let n = 0; n < 5; n += 1) ids.push(await seed(pool));
    // checked 50, 40, 30 minutes ago, two never
    for (const [i, minutes] of [[0, 50], [1, 40], [2, 30]]) await pool.query("UPDATE interview_sessions SET handoff_reconciled_at = now() - ($2 || ' minutes')::interval WHERE session_id=$1", [ids[i], String(minutes)]);
    const first = (await handoffStore.claimReconcileBatch(pool, { limit: 3, intervalMs: 600000 })).map((r) => r.session_id);
    assert.deepEqual(first.slice(0, 2).sort(), [ids[3], ids[4]].sort(), "never-checked first");
    assert.equal(first[2], ids[0], "then the oldest check");
    const second = (await handoffStore.claimReconcileBatch(pool, { limit: 3, intervalMs: 600000 })).map((r) => r.session_id);
    assert.deepEqual(second, [ids[1], ids[2]], "the rows just stamped wait for the next interval");
  });
});

test("L3 with batch 2 over 5 live links every link is checked by the third pass", { skip }, async () => {
  await withSchema(async ({ pool, reconciler }) => {
    for (let n = 0; n < 5; n += 1) await seed(pool);
    const checked = [];
    for (let pass = 0; pass < 3; pass += 1) checked.push((await reconciler(2).runOnce()).checked);
    assert.deepEqual(checked, [2, 2, 1]);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM interview_sessions WHERE handoff_reconciled_at IS NULL")).rows[0].n, 0);
  });
});

test("L3 links of finalized and of expired (24 h) sessions are closed, not checked; a live session keeps its link", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row, asked }) => {
    const live = await seed(pool, { minutes: 60 });
    const finalized = await seed(pool, { minutes: 20 });
    const expired = await seed(pool, { minutes: 25 * 60 });
    const young = await seed(pool, { minutes: 1, focus: false });
    await pool.query("UPDATE interview_sessions SET finalized_at = now() WHERE session_id=$1", [finalized]);
    assert.equal((await reconciler().runOnce()).checked, 1, "only the live session is checked");
    assert.equal(asked.length, 1);
    for (const id of [finalized, expired]) {
      const after = await row(id);
      assert.equal(after.handoff_review_id, null);
      assert.equal(after.handoff_document_id, null);
      assert.ok(after.handoff_revoked_at, "a closed focus row is stamped like a revocation (its CHECK)");
      assert.equal(after.session_kind, "focus");
      assert.equal(after.handoff_reconciled_at, null);
    }
    assert.ok((await row(live)).handoff_review_id);
    assert.ok((await row(young)).handoff_review_id, "a session inside its start window keeps the link");
  });
});

test("L3 a pass with nothing to check still closes ended sessions; a refunded row is not checked", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    const ended = await seed(pool, { minutes: 30 });
    await pool.query("UPDATE interview_sessions SET finalized_at = now() WHERE session_id=$1", [ended]);
    assert.equal(await reconciler().runOnce(), "idle");
    assert.equal((await row(ended)).handoff_review_id, null);
    const refunded = await seed(pool, { minutes: 30 });
    await pool.query("UPDATE interview_sessions SET refunded_at = now() WHERE session_id=$1", [refunded]);
    assert.equal(await reconciler().runOnce(), "idle");
    assert.equal((await row(refunded)).handoff_reconciled_at, null);
  });
});
