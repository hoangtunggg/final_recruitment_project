// Phase 09 storage: claim / refund / lock / revoke of interview sessions. The same table-driven cases run on the in-memory
// twin (always) and on Postgres (own schema, only with TEST_DATABASE_URL); the SQL-only tests cover the migration and checks.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

process.env.JWT_SECRET = "y".repeat(40);
const history = require("../src/history-store");
const { fakeAdapter, sqlAdapter } = require("../test-support/handoff-store-adapters");

const skip = !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL not set";
const USER = crypto.randomUUID();
const OTHER = crypto.randomUUID();
const REVIEW = crypto.randomUUID();
const REVIEW2 = crypto.randomUUID();
const DOC = crypto.randomUUID();
const CONSENTS = {
  cv_studio: { granted: true, notice_version: "v1", granted_at: "2026-12-01T10:00:00.123Z" },
  interview_handoff: { granted: true, notice_version: "h1", granted_at: "2026-12-01T10:05:00.456Z" },
};
const ON = (reviewId = null) => ({ on: true, reviewId });
let counter = 0;
const sid = () => `session-${Date.now()}-${counter += 1}`;
const start = (sessionId, extra = {}) => ({ sessionId, userId: USER, track: "backend", level: "junior", jobId: null, jobTitle: null, ...extra });

function cases(name, make, options = {}) {
  const run = (title, body) => test(`${name}: ${title}`, options, async () => { const s = await make(); try { await body(s); } finally { await s.close(); } });
  const lock = (s, id, extra = {}) => s.lockKind(null, { sessionId: id, userId: USER, kind: "focus", reviewId: REVIEW, documentId: DOC, consents: CONSENTS, ...extra });

  run("a new start: flag off writes no handoff columns, flag on 'none' or a pending review", async (s) => {
    const [a, b, c] = [sid(), sid(), sid()];
    assert.deepEqual(await s.claimSession(null, start(a, { handoff: { on: false, reviewId: REVIEW } })), { status: "new", kind: null });
    assert.deepEqual(await s.claimSession(null, start(b, { handoff: ON() })), { status: "new", kind: "none" });
    assert.deepEqual(await s.claimSession(null, start(c, { handoff: ON(REVIEW) })), { status: "new", kind: null });
    assert.equal((await s.row(a)).handoff_review_id, null);
    assert.equal((await s.row(c)).handoff_review_id, REVIEW);
    assert.equal((await s.claimSession(null, start(sid(), { userId: OTHER }))).status, "new");
  });

  run("forbidden for another user, reused when finalized or older than 5 minutes, retry inside the window without a charge", async (s) => {
    const id = sid();
    await s.claimSession(null, start(id, { handoff: ON(REVIEW) }));
    assert.equal((await s.claimSession(null, start(id, { userId: OTHER, handoff: ON(REVIEW) }))).status, "forbidden");
    assert.equal((await s.claimSession(null, start(id, { handoff: ON(REVIEW) }))).status, "retry");
    assert.equal(await s.usedToday(null, USER), 1);
    await s.finalize(id);
    assert.equal((await s.claimSession(null, start(id, { handoff: ON(REVIEW) }))).status, "reused");
    const old = sid();
    await s.claimSession(null, start(old));
    await s.rawAge(old, 6 * 60 * 1000);
    assert.equal((await s.claimSession(null, start(old))).status, "reused");
  });

  run("mismatch and revoked answers come before the quota is touched", async (s) => {
    const [plain, pending, other] = [sid(), sid(), sid()];
    await s.claimSession(null, start(plain, { handoff: ON() }));
    await s.claimSession(null, start(pending, { handoff: ON(REVIEW) }));
    await s.claimSession(null, start(other, { handoff: ON(REVIEW) }));
    assert.equal(await s.usedToday(null, USER), 3, "the limit is reached");
    assert.equal((await s.claimSession(null, start(plain, { handoff: ON(REVIEW) }))).status, "mismatch", "none -> focus");
    assert.equal((await s.claimSession(null, start(pending, { handoff: ON() }))).status, "mismatch", "pending -> none");
    assert.equal((await s.claimSession(null, start(pending, { handoff: ON(REVIEW2) }))).status, "mismatch", "other review");
    assert.equal((await s.claimSession(null, start(plain, { handoff: ON() }))).status, "retry");
    await s.markRevoked(null, { userId: USER, revokedAt: new Date(Date.now() + 1000).toISOString() });
    assert.equal((await s.claimSession(null, start(other, { handoff: ON(REVIEW) }))).status, "revoked");
    assert.equal((await s.claimSession(null, start(sid(), { handoff: ON() }))).status, "quota");
  });

  run("lockKind: focus stores ids, versions and times as received; none clears the review; the other kind or review conflicts", async (s) => {
    const [a, b, c] = [sid(), sid(), sid()];
    for (const id of [a, b, c]) await s.claimSession(null, start(id, { handoff: ON(REVIEW) }));
    assert.deepEqual(await lock(s, a), { status: "ok", kind: "focus" });
    const row = await s.row(a);
    assert.deepEqual([row.session_kind, row.handoff_review_id, row.handoff_document_id, row.cv_studio_notice_version, row.handoff_notice_version], ["focus", REVIEW, DOC, "v1", "h1"]);
    assert.equal(new Date(row.cv_studio_granted_at).getTime(), Date.parse(CONSENTS.cv_studio.granted_at));
    assert.equal(new Date(row.handoff_granted_at).getTime(), Date.parse(CONSENTS.interview_handoff.granted_at));
    assert.deepEqual(await lock(s, a), { status: "ok", kind: "focus" }, "idempotent");
    assert.deepEqual(await lock(s, a, { kind: "none" }), { status: "mismatch" }, "focus never downgrades");
    assert.deepEqual(await lock(s, b, { kind: "none", documentId: null, consents: null }), { status: "ok", kind: "none" });
    const downgraded = await s.row(b);
    assert.deepEqual([downgraded.session_kind, downgraded.handoff_review_id, downgraded.handoff_granted_at], ["none", null, null]);
    assert.deepEqual(await lock(s, c, { reviewId: REVIEW2 }), { status: "mismatch" });
    assert.deepEqual(await lock(s, sid()), { status: "mismatch" }, "unknown session");
    assert.deepEqual(await lock(s, c, { userId: OTHER }), { status: "mismatch" }, "other user");
  });

  run("refund: DELETE while the kind is unlocked, soft once locked; the quota comes back; a refunded id cannot be continued", async (s) => {
    const [hard, soft, plain] = [sid(), sid(), sid()];
    await s.claimSession(null, start(hard, { handoff: ON(REVIEW) }));
    await s.claimSession(null, start(soft, { handoff: ON(REVIEW) }));
    await s.claimSession(null, start(plain, { handoff: ON() }));
    await lock(s, soft);
    assert.equal(await s.usedToday(null, USER), 3);
    await s.refundSession(null, hard, USER);
    await s.refundSession(null, soft, USER);
    await s.refundSession(null, plain, OTHER);
    assert.equal(await s.row(hard), undefined, "hard refund removes the row");
    assert.ok((await s.row(soft)).refunded_at, "soft refund keeps it");
    assert.equal(await s.usedToday(null, USER), 1);
    assert.equal(await s.ownsSession(null, soft, USER), false);
    assert.equal(await s.ownsSession(null, plain, USER), true);
  });

  run("reclaiming a soft-refunded id charges again and keeps kind and review; the quota can refuse it; mismatch still wins", async (s) => {
    const id = sid();
    await s.claimSession(null, start(id, { handoff: ON(REVIEW) }));
    await lock(s, id);
    await s.refundSession(null, id, USER);
    assert.equal((await s.claimSession(null, start(id, { handoff: ON(REVIEW2) }))).status, "mismatch");
    assert.deepEqual(await s.claimSession(null, start(id, { handoff: ON(REVIEW) })), { status: "new", kind: "focus" });
    assert.equal(await s.usedToday(null, USER), 1);
    assert.equal((await s.row(id)).refunded_at, null);
    assert.equal((await s.row(id)).handoff_review_id, REVIEW);
    await s.refundSession(null, id, USER);
    await Promise.all([sid(), sid(), sid()].map((x) => s.claimSession(null, start(x))));
    assert.equal((await s.claimSession(null, start(id, { handoff: ON(REVIEW) }))).status, "quota");
    const legacy = sid();
    await s.claimSession(null, start(legacy, { handoff: { on: false } }));
    await s.refundSession(null, legacy, USER);
    assert.equal(await s.row(legacy), undefined, "flag off: the old DELETE");
  });

  run("markRevoked filters by user and time, clears the links, is idempotent and ignores sessions without a review", async (s) => {
    const [a, b, plain, mine] = [sid(), sid(), sid(), sid()];
    await s.claimSession(null, start(a, { handoff: ON(REVIEW) }));
    await lock(s, a);
    await s.claimSession(null, start(b, { handoff: ON(REVIEW) }));
    await s.claimSession(null, start(plain, { handoff: ON() }));
    await s.claimSession(null, start(mine, { userId: OTHER, handoff: ON(REVIEW) }));
    const before = new Date(Date.now() - 60000).toISOString();
    assert.equal(await s.markRevoked(null, { userId: USER, revokedAt: before }), 0, "started after the revocation");
    const after = new Date(Date.now() + 60000).toISOString();
    assert.equal(await s.markRevoked(null, { userId: USER, revokedAt: after }), 2);
    assert.equal(await s.markRevoked(null, { userId: USER, revokedAt: after }), 0, "idempotent");
    for (const id of [a, b]) {
      const row = await s.row(id);
      assert.deepEqual([row.handoff_review_id, row.handoff_document_id, Boolean(row.handoff_revoked_at)], [null, null, true]);
    }
    assert.equal((await s.row(a)).session_kind, "focus", "the running interview keeps its kind");
    assert.equal((await s.row(plain)).handoff_revoked_at, null);
    assert.equal((await s.row(mine)).handoff_revoked_at, null);
    assert.deepEqual(await lock(s, b), { status: "revoked" });
  });
}

cases("fake store", async () => fakeAdapter());
cases("postgres", sqlAdapter, { skip });

test("postgres: migration 007 is rerunnable and keeps data", { skip }, async () => {
  const s = await sqlAdapter();
  try {
    const id = sid();
    await s.claimSession(null, start(id, { handoff: ON(REVIEW) }));
    const sql = require("node:fs").readFileSync(require("node:path").join(__dirname, "../migrations/007_interview_handoff.sql"), "utf8");
    await s.pool.query(sql);
    assert.equal((await s.row(id)).handoff_review_id, REVIEW);
  } finally { await s.close(); }
});

test("postgres: the checks reject a none session with a review, a refunded unlocked session and an incomplete focus", { skip }, async () => {
  const s = await sqlAdapter();
  try {
    const insert = (cols, vals) => s.pool.query(`INSERT INTO interview_sessions (session_id, user_id, ${cols}) VALUES ('${sid()}', '${USER}', ${vals})`);
    await assert.rejects(insert("session_kind, handoff_review_id", `'none', '${REVIEW}'`), /interview_sessions_none_has_no_ref/);
    await assert.rejects(insert("session_kind", "'weird'"), /interview_sessions_kind_check/);
    await assert.rejects(insert("refunded_at", "now()"), /interview_sessions_refund_needs_kind/);
    await assert.rejects(insert("session_kind, handoff_review_id", `'focus', '${REVIEW}'`), /interview_sessions_focus_is_complete/);
    await insert("session_kind, handoff_revoked_at", "'focus', now()");
    await insert("session_kind, refunded_at", "'none', now()");
  } finally { await s.close(); }
});

test("postgres: history lists and opens only sessions that are not refunded", { skip }, async () => {
  const s = await sqlAdapter();
  try {
    const [kept, refunded] = [sid(), sid()];
    await s.claimSession(null, start(kept, { handoff: ON() }));
    await s.claimSession(null, start(refunded, { handoff: ON() }));
    await s.refundSession(null, refunded, USER);
    assert.deepEqual((await history.listHistory(s.pool, USER)).map((r) => r.session_id), [kept]);
    assert.equal(await history.getHistory(s.pool, refunded, USER), null);
    assert.equal((await history.getHistory(s.pool, kept, USER)).session_id, kept);
  } finally { await s.close(); }
});
