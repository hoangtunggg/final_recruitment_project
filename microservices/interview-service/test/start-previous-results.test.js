// POST /ai/start and previous_results: the browser can never inject it, the stored one is attached for a plain start,
// a failing lookup never blocks the interview, and a CV-review (handoff) session gets none.
const test = require("node:test");
const assert = require("node:assert");
const { startHandoffHarness, REVIEW, USER } = require("../test-support/handoff-harness");

const FORGED = { topics: [{ topic_ref: "java.forged.weak", score: 0 }] };
const STORED = { level: "junior", finalized_at: "2026-11-30T10:00:00.000Z", topics: [{ topic_ref: "java.spring.transaction", score: 3.5 }] };

async function withHarness(options, fn) {
  const h = await startHandoffHarness(options);
  try { await fn(h); } finally { await h.stop(); }
}

for (const handoff of [true, false]) {
  test(`browser previous_results never reaches ai-service (handoff flag ${handoff ? "on" : "off"})`, async () => {
    await withHarness({ handoff }, async (h) => {
      assert.equal((await h.start({ previous_results: FORGED })).status, 200);
      assert.ok(!("previous_results" in h.sentBody()));
    });
  });
}

test("browser previous_results is replaced by the stored one, not merged", async () => {
  const calls = [];
  const previousResults = async (pool, sessionId, userId) => { calls.push({ sessionId, userId }); return STORED; };
  await withHarness({ deps: { previousResults } }, async (h) => {
    assert.equal((await h.startFixed("sess-prev-1", { previous_results: FORGED })).status, 200);
    assert.deepEqual(h.sentBody().previous_results, STORED);
    assert.deepEqual(calls, [{ sessionId: "sess-prev-1", userId: USER }]);
  });
});

test("stored previous results are forwarded", async () => {
  await withHarness({ deps: { previousResults: async () => STORED } }, async (h) => {
    assert.equal((await h.start()).status, 200);
    assert.deepEqual(h.sentBody().previous_results.topics, STORED.topics);
  });
});

test("a failing lookup still starts the interview", async () => {
  await withHarness({ deps: { previousResults: async () => { throw new Error("db down"); } } }, async (h) => {
    const res = await h.start({ previous_results: FORGED });
    assert.equal(res.status, 200);
    assert.equal(h.aiStarts().length, 1);
    assert.ok(!("previous_results" in h.sentBody()));
    assert.ok(h.state.logs.some((l) => l.includes("previous_results_failed")));
  });
});

test("handoff sessions get no previous_results", async () => {
  let looked = 0;
  await withHarness({ deps: { previousResults: async () => { looked += 1; return STORED; } } }, async (h) => {
    assert.equal((await h.start({ handoff_review_id: REVIEW })).status, 200);
    assert.ok("handoff" in h.sentBody());
    assert.ok(!("previous_results" in h.sentBody()));
    assert.equal(looked, 0);
  });
});
