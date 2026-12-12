// previous-results.js with a fake pool that applies the same rules as PREVIOUS_SQL (same user + track, other session,
// finalized, not refunded, not a focus session, report has topics, newest first).
const test = require("node:test");
const assert = require("node:assert");
const { topicsFromReport, loadPreviousResults, MAX_TOPICS } = require("../src/previous-results");

const row = (id, over = {}) => ({
  session_id: id, user_id: "u1", track: "java_backend", level: "junior", finalized_at: new Date("2026-11-30T10:00:00Z"),
  refunded_at: null, session_kind: null,
  report: { topics: [{ catalog_ref: "java.spring.transaction", score: 4.5 }] }, ...over,
});

function fakePool(rows) {
  return {
    calls: [],
    async query(sql, [sessionId, userId]) {
      this.calls.push({ sql, sessionId, userId });
      const cur = rows.find((r) => r.session_id === sessionId && r.user_id === userId);
      const found = cur ? rows
        .filter((p) => p.user_id === cur.user_id && p.track === cur.track && p.session_id !== cur.session_id
          && p.finalized_at && !p.refunded_at && p.session_kind !== "focus" && p.report && "topics" in p.report)
        .sort((a, b) => b.finalized_at - a.finalized_at)
        .slice(0, 1) : [];
      return { rows: found.map((p) => ({ level: p.level, finalized_at: p.finalized_at, topics: p.report.topics })) };
    },
  };
}

test("topicsFromReport drops bad refs, out-of-range scores and caps at 12", () => {
  const topics = [
    { catalog_ref: "java.spring.transaction", score: 4 },
    { catalog_ref: null, score: 5 },
    { catalog_ref: "", score: 5 },
    { catalog_ref: "scn.checkout-outage", score: 5 },
    { catalog_ref: "Bad Ref", score: 5 },
    { catalog_ref: `java.${"a".repeat(130)}`, score: 5 },
    { catalog_ref: "java.core.a", score: 11 },
    { catalog_ref: "java.core.b", score: -1 },
    { catalog_ref: "java.core.c", score: "7" },
    { catalog_ref: "java.core.d" },
    { catalog_ref: "java.core.e", score: NaN },
    { catalog_ref: "java.core.zero", score: 0 },
    { catalog_ref: "java.core.ten", score: 10 },
    null,
  ];
  assert.deepEqual(topicsFromReport({ topics }), [
    { topic_ref: "java.spring.transaction", score: 4 },
    { topic_ref: "java.core.zero", score: 0 },
    { topic_ref: "java.core.ten", score: 10 },
  ]);
  const many = Array.from({ length: 20 }, (_, i) => ({ catalog_ref: `java.core.t${i}`, score: 5 }));
  const capped = topicsFromReport({ topics: many });
  assert.equal(capped.length, MAX_TOPICS);
  assert.equal(capped[0].topic_ref, "java.core.t0");
  assert.deepEqual(topicsFromReport(null), []);
  assert.deepEqual(topicsFromReport({ topics: "x" }), []);
});

test("loadPreviousResults picks the newest finalized non-focus session of the same user and track", async () => {
  const pool = fakePool([
    row("cur", { finalized_at: null, report: {} }),
    row("old", { finalized_at: new Date("2026-10-01T00:00:00Z"), report: { topics: [{ catalog_ref: "java.core.old", score: 3 }] } }),
    row("new", { report: { topics: [{ catalog_ref: "java.core.new", score: 8 }, { catalog_ref: "scn.x", score: 2 }] } }),
    row("focus", { session_kind: "focus", finalized_at: new Date("2026-12-01T00:00:00Z") }),
    row("refunded", { refunded_at: new Date(), finalized_at: new Date("2026-12-02T00:00:00Z") }),
    row("other-user", { user_id: "u2", finalized_at: new Date("2026-12-03T00:00:00Z") }),
    row("other-track", { track: "python", finalized_at: new Date("2026-12-04T00:00:00Z") }),
  ]);
  assert.deepEqual(await loadPreviousResults(pool, "cur", "u1"), {
    level: "junior", finalized_at: "2026-11-30T10:00:00.000Z", topics: [{ topic_ref: "java.core.new", score: 8 }],
  });
  assert.match(pool.calls[0].sql, /session_kind IS DISTINCT FROM 'focus'/);
});

test("loadPreviousResults omits an unknown level and returns null without a previous session", async () => {
  const pool = fakePool([row("cur", { finalized_at: null }), row("p", { level: "wizard" })]);
  const result = await loadPreviousResults(pool, "cur", "u1");
  assert.equal("level" in result, false);
  assert.equal(await loadPreviousResults(fakePool([row("cur", { finalized_at: null })]), "cur", "u1"), null);
});

test("loadPreviousResults returns null when the only previous report has no catalog_ref", async () => {
  const pool = fakePool([
    row("cur", { finalized_at: null }),
    row("legacy", { report: { topics: [{ topic: "Rollback", score: 5 }] } }),
  ]);
  assert.equal(await loadPreviousResults(pool, "cur", "u1"), null);
});
