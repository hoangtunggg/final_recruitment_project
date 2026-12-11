// Reclaim of a soft-refunded session id (in-memory twin always, Postgres with TEST_DATABASE_URL): the clock restarts, the quota is charged
// again, and a flag-off reclaim leaves a plain legacy row.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { fakeAdapter, sqlAdapter } = require("../test-support/handoff-store-adapters");

const skip = !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set";
const USER = crypto.randomUUID();
const REVIEW = crypto.randomUUID();
const CONSENTS = {
  cv_studio: { granted: true, notice_version: "v1", granted_at: "2026-12-01T10:00:00.123Z" },
  interview_handoff: { granted: true, notice_version: "h1", granted_at: "2026-12-01T10:05:00.456Z" },
};
const start = (sessionId, handoff) => ({ sessionId, userId: USER, track: "backend", level: "junior", jobId: null, jobTitle: null, ...(handoff ? { handoff } : {}) });

for (const [name, make, options] of [["memory", async () => fakeAdapter(), {}], ["sql", sqlAdapter, { skip }]]) {
  const run = (title, body) => test(`${name}: ${title}`, options, async () => { const s = await make(); try { await body(s); } finally { await s.close(); } });
  const softRefunded = async (s, id, ageMs) => {
    await s.claimSession(null, start(id, { on: true, reviewId: REVIEW }));
    await s.lockKind(null, { sessionId: id, userId: USER, kind: "focus", reviewId: REVIEW, documentId: crypto.randomUUID(), consents: CONSENTS });
    await s.refundSession(null, id, USER);
    await s.rawAge(id, ageMs);
  };

  run("a reclaim restarts started_at, so the session counts for today again", async (s) => {
    const id = `reclaim-${crypto.randomUUID()}`;
    await softRefunded(s, id, 3 * 24 * 3600 * 1000);
    assert.equal(await s.usedToday(null, USER), 0);
    assert.equal((await s.claimSession(null, start(id, { on: true, reviewId: REVIEW }))).status, "new");
    assert.ok(Date.now() - new Date((await s.row(id)).started_at).getTime() < 60000, "started_at is now");
    assert.equal(await s.usedToday(null, USER), 1);
  });

  run("a flag-off reclaim clears every handoff column (ids, consent stamps, revoke and reconcile marks)", async (s) => {
    const id = `reclaim-${crypto.randomUUID()}`;
    await softRefunded(s, id, 1000);
    assert.ok((await s.row(id)).cv_studio_granted_at, "the refunded focus row still carries its stamps");
    assert.equal((await s.claimSession(null, start(id))).status, "new");
    const after = await s.row(id);
    for (const column of ["session_kind", "handoff_review_id", "handoff_document_id", "cv_studio_notice_version", "cv_studio_granted_at", "handoff_notice_version", "handoff_granted_at", "handoff_revoked_at", "handoff_reconciled_at"]) {
      assert.equal(after[column] ?? null, null, column);
    }
    assert.equal(after.refunded_at ?? null, null);
  });
}
