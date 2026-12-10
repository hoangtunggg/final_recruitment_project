// POST /ai/start with the interview handoff (phase 09): body stripping, the checks of step 2, unavailable, kind lock, retries, refunds.
const test = require("node:test");
const assert = require("node:assert");
const { startHandoffHarness, REVIEW, OTHER_REVIEW, JOB, MARKER, HANDOFF } = require("../test-support/handoff-harness");

async function withHarness(options, fn) {
  const h = await startHandoffHarness(options);
  try { await fn(h); } finally { await h.stop(); }
}
const FORGED = { skills_weak: [{ skill: "forged", evidence_ids: [] }], skills_strong: [], skills_missing: [] };

test("flag off: old flow exactly - handoff keys stripped, no resume-service call, a failed start is deleted", async () => {
  await withHarness({ handoff: false }, async (h) => {
    const res = await h.start({ handoff_review_id: REVIEW, handoff: FORGED, interview_handoff: FORGED, job_id: JOB, job_title: "Dev", level: "junior" });
    assert.equal(res.status, 200);
    assert.deepStrictEqual(Object.keys(h.sentBody()).sort(), ["level", "session_id", "track"]);
    assert.equal(h.state.calls.resume.length, 0);
    assert.equal([...h.sessions.rows.values()][0].session_kind, null);
    h.state.startAnswer = { status: 400, body: { error: "bad" } };
    assert.equal((await h.start({ handoff_review_id: REVIEW })).status, 400);
    assert.equal(h.sessions.rows.size, 1, "the failed start was deleted");
    assert.equal(await h.used(), 1);
  });
});

test("handoff flag on but CV Studio off counts as off", async () => {
  await withHarness({ studio: false }, async (h) => {
    assert.equal((await h.start({ handoff_review_id: REVIEW })).status, 200);
    assert.equal(h.state.calls.resume.length, 0);
    assert.equal(h.sentBody().handoff_review_id, undefined);
  });
});

test("flag on: a browser handoff without a review id is stripped and the session is kind none", async () => {
  await withHarness({}, async (h) => {
    assert.equal((await h.start({ handoff: FORGED, interview_handoff: FORGED, handoff_review_id: null })).status, 200);
    assert.deepStrictEqual(Object.keys(h.sentBody()).sort(), ["session_id", "track"]);
    assert.equal([...h.sessions.rows.values()][0].session_kind, "none");
    assert.equal(h.state.calls.resume.length, 0);
  });
});

test("flag on: a review id that is not a uuid is a 400 and nothing is claimed", async () => {
  await withHarness({}, async (h) => {
    for (const bad of ["nope", 5, {}]) {
      const res = await h.start({ handoff_review_id: bad });
      assert.equal(res.status, 400);
      assert.equal((await res.json()).code, "invalid_request");
    }
    assert.equal(h.sessions.rows.size, 0);
    assert.equal(h.aiStarts().length, 0);
  });
});

const FAILURES = [
  ["review not found", (s) => { s.reviewStatus = 404; }, 404, "handoff_review_not_found", undefined],
  ["no cv_studio consent", (s) => { s.cv = false; s.handoffConsent = false; }, 403, "handoff_consent_required", { missing: ["cv_studio", "interview_handoff"] }],
  ["no handoff consent", (s) => { s.handoffConsent = false; }, 403, "handoff_consent_required", { missing: ["interview_handoff"] }],
  ["document changed", (s) => { s.current = 3; }, 409, "review_stale", { reason: "document_changed" }],
  ["review version changed", (s) => { s.reviewVersion = "rv0"; }, 409, "review_stale", { reason: "review_version" }],
  ["review without handoff", (s) => { s.interviewHandoff = null; }, 409, "review_stale", { reason: "no_handoff" }],
  ["job review, start without the job", (s) => { s.jobId = JOB; s.jdHash = "h1"; }, 409, "handoff_job_mismatch", undefined],
  ["pasted review, start with a job", (s) => { s.jdHash = "p1"; }, 409, "handoff_job_mismatch", undefined, { job_id: JOB }],
  ["job review, other job", (s) => { s.jobId = "55555555-5555-4555-8555-555555555555"; s.jdHash = "h1"; }, 409, "handoff_job_mismatch", undefined, { job_id: JOB }],
  ["job JD changed", (s) => { s.jobId = JOB; s.jdHash = "old"; }, 409, "review_stale", { reason: "jd_changed" }, { job_id: JOB }],
];
for (const [name, arrange, status, code, details, extra] of FAILURES) {
  test(`start with a review: ${name} -> ${status} ${code}, no AI call, quota back`, async () => {
    await withHarness({}, async (h) => {
      arrange(h.state);
      const res = await h.start({ handoff_review_id: REVIEW, ...extra });
      const body = await res.json();
      assert.equal(res.status, status);
      assert.equal(body.code, code);
      if (details) assert.deepStrictEqual(body.details, details);
      assert.equal(h.aiStarts().length, 0);
      assert.equal(h.sessions.rows.size, 0, "unlocked row deleted");
      assert.equal(await h.used(), 0);
    });
  });
}

test("pasted review (no job) and no-JD review pass the job rule; a job review with its own job passes freshness", async () => {
  await withHarness({}, async (h) => {
    h.state.jdHash = "p1";
    assert.equal((await h.start({ handoff_review_id: REVIEW })).status, 200);
    h.state.jdHash = "";
    assert.equal((await h.start({ handoff_review_id: REVIEW, job_id: JOB })).status, 200);
    h.state.jobId = JOB; h.state.jdHash = "h1";
    assert.equal((await h.start({ handoff_review_id: REVIEW, job_id: JOB })).status, 200);
    assert.equal(h.aiStarts().length, 3);
  });
});

const UNAVAILABLE = [
  ["job JD unknown", (s) => { s.jobId = JOB; s.jdHash = "h1"; s.jobJd = { state: "not_ready" }; }, { job_id: JOB }],
  ["resume-service down for the review", (s) => { s.reviewStatus = 503; }],
  ["resume-service down for the consents", (s) => { s.consentStatus = 503; }],
  ["capabilities fail", (s) => { s.caps.status = 500; }],
  ["AI feature off", (s) => { s.caps.feature = false; }],
];
for (const [name, arrange, extra] of UNAVAILABLE) {
  test(`unavailable (${name}): plain start with X-Handoff-Status, kind none, link cleared`, async () => {
    await withHarness({}, async (h) => {
      arrange(h.state);
      const res = await h.start({ handoff_review_id: REVIEW, ...extra });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-handoff-status"), "unavailable");
      assert.match(res.headers.get("access-control-expose-headers"), /X-Handoff-Status/i);
      const sent = h.sentBody();
      assert.equal(sent.handoff, undefined);
      assert.equal(sent.handoff_review_id, undefined);
      const row = [...h.sessions.rows.values()][0];
      assert.equal(row.session_kind, "none");
      assert.equal(row.handoff_review_id, null);
    });
  });
}

test("happy path: the AI gets the STORED lists, the row is locked focus with the consents; no header, no review id", async () => {
  await withHarness({}, async (h) => {
    const res = await h.startFixed("sess-happy-1", { handoff_review_id: REVIEW.toUpperCase(), handoff: FORGED });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-handoff-status"), null);
    assert.deepStrictEqual(h.sentBody().handoff, HANDOFF);
    assert.equal(h.sentBody().handoff_review_id, undefined);
    const row = h.row("sess-happy-1");
    assert.equal(row.session_kind, "focus");
    assert.equal(row.handoff_review_id, REVIEW);
    assert.equal(row.handoff_notice_version, "v1");
    assert.equal(row.handoff_granted_at.getTime(), Date.parse("2026-12-01T00:00:00.123Z"));
    assert.deepStrictEqual(Object.keys(h.sentBody().handoff).sort(), ["skills_missing", "skills_strong", "skills_weak"]);
  });
});

test("a stored handoff with missing lists sends empty lists, never extra keys", async () => {
  await withHarness({}, async (h) => {
    h.state.interviewHandoff = { skills_weak: [{ skill: "x", evidence_ids: [] }], extra: "no" };
    await h.start({ handoff_review_id: REVIEW });
    assert.deepStrictEqual(h.sentBody().handoff, { skills_strong: [], skills_weak: [{ skill: "x", evidence_ids: [] }], skills_missing: [] });
  });
});
