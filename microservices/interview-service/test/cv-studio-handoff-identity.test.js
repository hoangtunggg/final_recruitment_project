// The owner of the review lookup is the JWT user, whatever the body says; retries and soft refunds charge only what they charged.
const test = require("node:test");
const assert = require("node:assert");
const { startHandoffHarness, REVIEW, USER, VICTIM } = require("../test-support/handoff-harness");

async function withHarness(options, fn) {
  const h = await startHandoffHarness(options);
  try { await fn(h); } finally { await h.stop(); }
}
const SPOOF = { user_id: VICTIM, userId: VICTIM, owner_id: VICTIM, owner: VICTIM, user: { id: VICTIM }, sub: VICTIM };

test("another user's review is 404 handoff_review_not_found, with the same body as an unknown review, and no AI call", async () => {
  await withHarness({}, async (h) => {
    h.state.owner = VICTIM;
    const other = await h.startFixed("sess-id-1", { handoff_review_id: REVIEW });
    assert.equal(other.status, 404);
    const otherBody = await other.json();
    h.state.owner = USER;
    h.state.reviewStatus = 404;
    const unknown = await h.startFixed("sess-id-2", { handoff_review_id: REVIEW });
    assert.equal(unknown.status, 404);
    assert.deepEqual(await unknown.json(), otherBody);
    assert.equal(h.aiStarts().length, 0);
    assert.equal(await h.used(), 0);
  });
});

test("a user_id (or any identity field) in the body or headers never changes the user of the review lookup", async () => {
  await withHarness({}, async (h) => {
    h.state.owner = VICTIM; // the review is the victim's; the caller is USER
    const res = await h.startFixed("sess-id-3", { handoff_review_id: REVIEW, ...SPOOF }, { "X-User-Id": VICTIM });
    assert.equal(res.status, 404, "the lookup runs as the JWT user, who does not own the review");
    assert.equal(h.aiStarts().length, 0);
    const lookups = h.state.calls.resume.filter((c) => c.path.includes("/reviews/"));
    assert.ok(lookups.length > 0);
    for (const call of lookups) assert.equal(new URLSearchParams(call.query).get("user_id"), USER);
  });
});

test("the identity fields of the body are not sent to ai-service either, and the own review still works", async () => {
  await withHarness({}, async (h) => {
    const res = await h.startFixed("sess-id-4", { handoff_review_id: REVIEW, ...SPOOF });
    assert.equal(res.status, 200);
    for (const call of h.state.calls.resume.filter((c) => c.path.includes("/consents/"))) assert.ok(call.path.endsWith(USER));
    assert.equal(h.row("sess-id-4").user_id, USER);
  });
});

test("a failed retry is not refunded: the row, the kind and the charge of the first start stay", async () => {
  await withHarness({}, async (h) => {
    assert.equal((await h.startFixed("sess-id-5", { handoff_review_id: REVIEW })).status, 200);
    h.state.startAnswer = { status: 422, body: { error: "invalid_handoff", message: "x", details: null } };
    assert.equal((await h.startFixed("sess-id-5", { handoff_review_id: REVIEW })).status, 422, "retry rejected by the AI");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(h.row("sess-id-5").refunded_at, null);
    assert.equal(await h.used(), 1);
    h.state.reviewStatus = 503;
    assert.equal((await h.startFixed("sess-id-5", { handoff_review_id: REVIEW })).status, 503, "retry whose check cannot be made");
    assert.equal(h.row("sess-id-5").refunded_at, null);
    assert.equal(await h.used(), 1);
  });
});

test("a database error while locking the kind gives the slot back and answers 500", async () => {
  await withHarness({}, async (h) => {
    h.sessions.lockKind = async () => { throw new Error("db down"); };
    const res = await h.startFixed("sess-id-6", { handoff_review_id: REVIEW });
    assert.equal(res.status, 500);
    assert.equal(h.aiStarts().length, 0);
    assert.equal(await h.used(), 0);
    assert.equal(h.row("sess-id-6"), undefined);
  });
});

test("flag off: handoff_review_id is stripped and the old flow runs, with X-Handoff-Status only when a review was asked for", async () => {
  for (const options of [{ handoff: false }, { studio: false }]) {
    await withHarness(options, async (h) => {
      const asked = await h.startFixed("sess-off-1", { handoff_review_id: REVIEW });
      assert.equal(asked.status, 200);
      assert.equal(asked.headers.get("x-handoff-status"), "unavailable");
      assert.match(asked.headers.get("access-control-expose-headers") || "", /x-handoff-status/i);
      const plain = await h.startFixed("sess-off-2");
      assert.equal(plain.status, 200);
      assert.equal(plain.headers.get("x-handoff-status"), null);
      assert.equal(plain.headers.get("access-control-expose-headers"), null);
      assert.equal("handoff_review_id" in h.sentBody(0), false);
      assert.equal(h.state.calls.resume.length, 0);
    });
  }
});

test("a granted consent without a usable granted_at or notice_version is 'unavailable': plain start, header, no focus row", async () => {
  for (const cvRaw of [{ granted: true, notice_version: "v1", granted_at: null }, { granted: true, notice_version: "v1", granted_at: "not a date" }, { granted: true, notice_version: 3, granted_at: "2026-12-01T00:00:00.000Z" }]) {
    await withHarness({}, async (h) => {
      h.state.cvRaw = cvRaw;
      const res = await h.startFixed("sess-bad-1", { handoff_review_id: REVIEW });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-handoff-status"), "unavailable");
      assert.equal(h.row("sess-bad-1").session_kind, "none");
      assert.equal("handoff" in h.sentBody(0), false);
    });
  }
});
