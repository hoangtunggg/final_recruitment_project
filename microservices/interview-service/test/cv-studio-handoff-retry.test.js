// POST /ai/start with the interview handoff: retries, downgrade rules, AI 422, abort, privacy.
const test = require("node:test");
const assert = require("node:assert");
const { startHandoffHarness, REVIEW, OTHER_REVIEW, MARKER } = require("../test-support/handoff-harness");

async function withHarness(options, fn) {
  const h = await startHandoffHarness(options);
  try { await fn(h); } finally { await h.stop(); }
}

test("retry: the same review and kind again is free; another review, none->focus and focus->none are 409", async () => {
  await withHarness({}, async (h) => {
    assert.equal((await h.startFixed("sess-retry-1", { handoff_review_id: REVIEW })).status, 200);
    assert.equal((await h.startFixed("sess-retry-1", { handoff_review_id: REVIEW })).status, 200);
    assert.equal(await h.used(), 1, "retry is not charged again");
    const other = await h.startFixed("sess-retry-1", { handoff_review_id: OTHER_REVIEW });
    assert.equal(other.status, 409);
    assert.equal((await other.json()).code, "handoff_retry_mismatch");
    assert.equal((await h.startFixed("sess-retry-1")).status, 409, "focus -> none");
    assert.equal((await h.startFixed("sess-retry-2")).status, 200);
    assert.equal((await h.startFixed("sess-retry-2", { handoff_review_id: REVIEW })).status, 409, "none -> focus");
    assert.equal(h.aiStarts().length, 3);
  });
});

test("a focus retry whose check cannot be made is 503 handoff_check_unavailable: no AI call, no downgrade", async () => {
  await withHarness({}, async (h) => {
    assert.equal((await h.startFixed("sess-503-1", { handoff_review_id: REVIEW })).status, 200);
    h.state.reviewStatus = 503;
    const res = await h.startFixed("sess-503-1", { handoff_review_id: REVIEW });
    assert.equal(res.status, 503);
    assert.equal((await res.json()).code, "handoff_check_unavailable");
    assert.equal(h.aiStarts().length, 1);
    assert.equal(h.row("sess-503-1").session_kind, "focus");
  });
});

test("AI 422 invalid_handoff: relayed, the session is soft-refunded (quota back, kind stays focus), a new try is charged again", async () => {
  await withHarness({}, async (h) => {
    h.state.startAnswer = { status: 422, body: { error: "invalid_handoff", message: "invalid handoff", details: null } };
    const res = await h.startFixed("sess-422-1", { handoff_review_id: REVIEW });
    assert.equal(res.status, 422);
    assert.equal((await res.json()).error, "invalid_handoff");
    assert.ok(h.row("sess-422-1").refunded_at);
    assert.equal(h.row("sess-422-1").session_kind, "focus");
    assert.equal(await h.used(), 0);
    h.state.startAnswer = null;
    assert.equal((await h.startFixed("sess-422-1", { handoff_review_id: REVIEW })).status, 200);
    assert.equal(await h.used(), 1);
  });
});

test("the browser leaving during the checks gives the slot back and never calls ai-service", async () => {
  await withHarness({}, async (h) => {
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    let reached;
    const arrived = new Promise((resolve) => { reached = resolve; });
    h.state.resumeGate = async () => { reached(); await gate; };
    const controller = new AbortController();
    const pending = h.start({ session_id: "sess-abort-1", handoff_review_id: REVIEW }, { signal: controller.signal }).catch(() => null);
    await arrived;
    controller.abort();
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 50)); // let the server see the close
    release();
    for (let i = 0; i < 40 && h.sessions.rows.size; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(h.sessions.rows.size, 0, "slot given back");
    assert.equal(h.aiStarts().length, 0);
  });
});

test("review content never reaches logs, response headers, resume-service URLs or AI headers", async () => {
  await withHarness({}, async (h) => {
    const ok = await h.startFixed("sess-priv-1", { handoff_review_id: REVIEW });
    h.state.caps.feature = false;
    const plain = await h.startFixed("sess-priv-2", { handoff_review_id: REVIEW });
    h.state.reviewStatus = 404;
    const failed = await h.startFixed("sess-priv-3", { handoff_review_id: REVIEW });
    const seen = [
      JSON.stringify([...ok.headers, ...plain.headers, ...failed.headers]),
      JSON.stringify(h.state.calls.resume), JSON.stringify(h.state.calls.ai.map((c) => c.headers)), h.state.logs.join("\n"),
    ].join("\n");
    assert.ok(!seen.includes(MARKER), "marker skill leaked");
    assert.ok(!seen.includes("evidence"), "handoff fields leaked");
  });
});
