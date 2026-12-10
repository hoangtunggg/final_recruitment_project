// R7: the reconciler on REAL SQL (own schema, only with TEST_DATABASE_URL): lost events, re-grant, unavailable resume-service,
// sessions that never got their kind, two reconcilers at once (SKIP LOCKED). Fake data only.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createHandoffReconciler } = require("../src/cv-studio/handoff-reconciler");
const { createSchema, seed, CONSENTS } = require("../test-support/handoff-sql-env");

const skip = !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set";
const quiet = { info() {}, warn() {}, error() {} };

async function withSchema(fn) {
  const schema = await createSchema();
  const reconciler = (getConsents) => createHandoffReconciler({ pool: schema.pool, logger: quiet, deps: { getConsents, intervalMs: 600000, batch: 50 } });
  const row = async (id) => (await schema.pool.query("SELECT * FROM interview_sessions WHERE session_id=$1", [id])).rows[0];
  try { await fn({ pool: schema.pool, reconciler, row }); } finally { await schema.drop(); }
}
const granted = async () => CONSENTS;
const off = (key) => async () => ({ ...CONSENTS, [key]: { granted: false, notice_version: null, granted_at: null } });

test("R7 consents unchanged: only handoff_reconciled_at is written; a young session and the next interval are left alone", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    const id = await seed(pool);
    const young = await seed(pool, { minutes: 1 });
    assert.deepEqual(await reconciler(granted).runOnce(), { checked: 1, revoked: 0, closed: 0, skipped: 0 });
    const after = await row(id);
    assert.ok(after.handoff_reconciled_at);
    assert.equal(after.handoff_revoked_at, null);
    assert.ok(after.handoff_review_id && after.handoff_document_id);
    assert.equal((await row(young)).handoff_reconciled_at, null);
    assert.equal(await reconciler(granted).runOnce(), "idle");
  });
});

test("R7 a lost event: revoked consent (either purpose, or a bumped notice version) is marked and the links removed", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    for (const key of ["cv_studio", "interview_handoff"]) {
      const id = await seed(pool);
      assert.equal((await reconciler(off(key)).runOnce()).revoked, 1);
      const after = await row(id);
      assert.ok(after.handoff_revoked_at);
      assert.equal(after.handoff_review_id, null);
      assert.equal(after.handoff_document_id, null);
      assert.equal(after.session_kind, "focus");
    }
  });
});

test("R7 a re-grant with a new granted_at marks the old session; the same time in another format does not", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    const same = await seed(pool);
    const otherFormat = { ...CONSENTS, cv_studio: { ...CONSENTS.cv_studio, granted_at: "2026-12-01T10:00:00.123000+00:00" } };
    assert.equal((await reconciler(async () => otherFormat).runOnce()).revoked, 0);
    assert.equal((await row(same)).handoff_revoked_at, null);
    await pool.query("UPDATE interview_sessions SET handoff_reconciled_at = NULL");
    const regrant = { ...CONSENTS, interview_handoff: { ...CONSENTS.interview_handoff, granted_at: "2026-12-05T00:00:00.000Z" } };
    assert.equal((await reconciler(async () => regrant).runOnce()).revoked, 1);
    assert.ok((await row(same)).handoff_revoked_at);
  });
});

test("R7 resume-service down: nothing is marked and the rows are retried at the next interval", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    const id = await seed(pool);
    const down = async () => { throw new Error("down"); };
    assert.deepEqual(await reconciler(down).runOnce(), { checked: 1, revoked: 0, closed: 0, skipped: 1 });
    assert.equal((await row(id)).handoff_revoked_at, null);
    await pool.query("UPDATE interview_sessions SET handoff_reconciled_at = now() - interval '11 minutes'");
    assert.equal((await reconciler(off("cv_studio")).runOnce()).revoked, 1);
  });
});

test("R7 a start that died between claim and lock: after the retry window its link is closed, inside it is kept", { skip }, async () => {
  await withSchema(async ({ pool, reconciler, row }) => {
    const dead = await seed(pool, { focus: false, minutes: 10 });
    const alive = await seed(pool, { focus: false, minutes: 3 });
    assert.deepEqual(await reconciler(granted).runOnce(), { checked: 2, revoked: 0, closed: 1, skipped: 0 });
    assert.equal((await row(dead)).handoff_review_id, null);
    assert.equal((await row(dead)).handoff_revoked_at, null);
    assert.ok((await row(alive)).handoff_review_id);
  });
});

test("R7 two reconcilers at once handle each row exactly once", { skip }, async () => {
  await withSchema(async ({ pool, reconciler }) => {
    const user = crypto.randomUUID();
    for (let n = 0; n < 12; n += 1) await seed(pool, { userId: n % 2 ? user : undefined });
    const seen = [];
    const spy = async () => { seen.push(1); return off("cv_studio")(); };
    const [a, b] = await Promise.all([reconciler(spy).runOnce(), reconciler(spy).runOnce()]);
    const total = (key) => [a, b].reduce((sum, r) => sum + (r === "idle" ? 0 : r[key]), 0);
    assert.equal(total("checked"), 12);
    assert.equal(total("revoked"), 12);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM interview_sessions WHERE handoff_revoked_at IS NOT NULL")).rows[0].n, 12);
  });
});
