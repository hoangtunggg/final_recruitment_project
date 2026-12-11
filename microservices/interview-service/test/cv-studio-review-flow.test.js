// POST /cv-studio/documents/:id/review: cache, revision, contract version, save rules, consent races.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, fakeUsage, deadUrl, DOC, USER, RESUME, REVIEW_VERSION } = require("../test-support/cv-studio-harness");

const REVIEW = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] };
const BODY = { revision: 2, ui_language: "en" };
const REVIEW_PATH = "/api/resume/review";
const REVIEW_ID = "33333333-3333-4333-8333-333333333333";

async function withHarness(run, options) {
  const h = await startHarness(options);
  h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: REVIEW });
  try { await run(h); } finally { await h.stop(); }
}
const review = (h, body = BODY) => h.post(`/documents/${DOC}/review`, body);
const noSave = (h) => assert.equal(h.state.calls.puts.length, 0);

test("review: AI payload is built from the stored document; saved; returned only after saving", async () => {
  await withHarness(async (h) => {
    const response = await review(h, { ...BODY, resume: { evil: 1 }, extraction_info: { evil: 1 } });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, data: { review_id: REVIEW_ID, document_revision: 2, review: REVIEW, jd_hash: "", job_id: null } });
    assert.deepEqual(JSON.parse(h.aiCalls(REVIEW_PATH)[0].raw), { resume: RESUME, extraction_info: { source: "parsed" }, ui_language: "en" });
    assert.deepEqual(h.state.calls.puts[0], {
      user_id: USER, document_id: DOC, document_revision: 2, jd_hash: "", job_id: null,
      review_version: REVIEW_VERSION, ui_language: "en", degraded: false, result: REVIEW,
    });
    assert.equal(h.usage.used, 1);
  });
});

test("review: a degraded result is saved with degraded=true", async () => {
  await withHarness(async (h) => {
    h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: { ...REVIEW, flags: { degraded: true } } });
    await review(h);
    assert.equal(h.state.calls.puts[0].degraded, true);
  });
});

test("review: cache hit (non-degraded, same key) is returned without AI call or quota", async () => {
  await withHarness(async (h) => {
    h.state.cached = { review_id: REVIEW_ID, document_revision: 2, degraded: false, result: REVIEW };
    const response = await review(h);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { review_id: REVIEW_ID, document_revision: 2, review: REVIEW, jd_hash: "", job_id: null });
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
    const lookup = h.state.calls.resume.find((c) => c.method === "GET" && c.path.endsWith("/studio/reviews"));
    assert.match(lookup.query, /review_version=review-v1/);
    assert.match(lookup.query, /document_revision=2/);
    assert.match(lookup.query, /ui_language=en/);
  });
});

test("review: a degraded cache entry does not satisfy the request; the AI is called again", async () => {
  await withHarness(async (h) => {
    h.state.cached = { review_id: REVIEW_ID, document_revision: 2, degraded: true, result: { ...REVIEW, fit_score: 1 } };
    const response = await review(h);
    assert.equal((await response.json()).data.review.fit_score, 71);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 1);
  });
});

test("review: revision mismatch -> 409 with current_revision, no AI call", async () => {
  await withHarness(async (h) => {
    const response = await review(h, { ...BODY, revision: 1 });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.code, "document_revision_conflict");
    assert.equal(body.details.current_revision, 2);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("review: bad input -> 400; no consent / unavailable / quota exhausted -> no AI call", async () => {
  await withHarness(async (h) => {
    for (const bad of [{}, { revision: "2", ui_language: "en" }, { revision: 0, ui_language: "en" }, { revision: 2, ui_language: "fr" }]) {
      assert.equal((await review(h, bad)).status, 400);
    }
    h.state.granted = false;
    assert.equal((await review(h)).status, 403);
    h.state.granted = true;
    h.state.docStatus = 500;
    const response = await review(h);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "consent_unavailable");
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
  });
  await withHarness(async (h) => {
    const response = await review(h);
    assert.equal(response.status, 429);
    assert.equal((await response.json()).code, "cv_studio_quota_exceeded");
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    noSave(h);
  }, { usage: fakeUsage(3) });
});

test("review: review_version missing or different -> 503 contract_version_mismatch, nothing saved", async () => {
  for (const body of [{ ...REVIEW, review_version: "other" }, { fit_score: 1, flags: {} }]) {
    await withHarness(async (h) => {
      h.state.ai[REVIEW_PATH] = () => ({ status: 200, body });
      const response = await review(h);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).code, "contract_version_mismatch");
      noSave(h);
    });
  }
});

test("review: capabilities are cached for 60 s; a capabilities failure -> 503, no AI review call", async () => {
  await withHarness(async (h) => {
    await review(h);
    await review(h);
    assert.equal(h.aiCalls("/api/resume/capabilities").length, 1);
  });
  await withHarness(async (h) => {
    h.state.capabilitiesStatus = 503;
    const response = await review(h);
    assert.equal(response.status, 503);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("review: AI answer over 512 KiB -> 502 upstream_response_too_large, nothing saved", async () => {
  await withHarness(async (h) => {
    h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: { ...REVIEW, pad: "x".repeat(524289) } });
    const response = await review(h);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).code, "upstream_response_too_large");
    noSave(h);
    assert.equal(h.usage.used, 1);
  });
});

test("review: quota per attempt; only 503 resume_busy and 404 are refunded", async () => {
  for (const [answer, refunded] of [
    [{ status: 503, body: { error: "resume_busy" } }, true],
    [{ status: 404, body: { error: "feature_disabled" } }, true],
    ["reset", false],
    [{ status: 503, body: { error: "misconfigured" } }, false],
    [{ status: 500, body: { error: "x" } }, false],
    ["hang", false],
  ]) {
    await withHarness(async (h) => {
      h.state.ai[REVIEW_PATH] = () => answer;
      const response = await review(h);
      assert.notEqual(response.status, 200);
      assert.equal(h.usage.used, refunded ? 0 : 1);
      noSave(h);
    });
  }
});

test("review: ai-service refusing the connection -> 502 ai_unreachable, refunded, nothing saved", async () => {
  await withHarness(async (h) => {
    assert.equal((await review(h)).status, 200); // primes the capabilities cache, so the refused call is the review itself
    const before = { used: h.usage.used, puts: h.state.calls.puts.length };
    process.env.AI_SERVICE_URL = await deadUrl();
    const response = await review(h);
    assert.equal(response.status, 502);
    assert.equal((await response.json()).code, "ai_unreachable");
    assert.equal(h.usage.used, before.used);
    assert.equal(h.usage.refunds, 1);
    assert.equal(h.state.calls.puts.length, before.puts);
  });
});
