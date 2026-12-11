// POST /cv-studio/documents/:id/review: capabilities cache on version change, the stored row wins, request ids, logs.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, deadUrl, DOC, REVIEW_VERSION, REVIEW_ID } = require("../test-support/cv-studio-harness");

const REVIEW = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] };
const BODY = { revision: 2, ui_language: "en" };
const REVIEW_PATH = "/api/resume/review";
const CAPS_PATH = "/api/resume/capabilities";

async function withHarness(run, options) {
  const h = await startHarness(options);
  h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: REVIEW });
  try { await run(h); } finally { await h.stop(); }
}
const review = (h) => h.post(`/documents/${DOC}/review`, BODY);

test("review: a version mismatch clears the capabilities cache, so the next attempt uses the new version", async () => {
  await withHarness(async (h) => {
    // ai-service was deployed with a new review_version after the capabilities were cached
    assert.equal((await review(h)).status, 200);
    h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: { ...REVIEW, review_version: "review-v2" } });
    const mismatch = await review(h);
    assert.equal(mismatch.status, 503);
    assert.equal((await mismatch.json()).code, "contract_version_mismatch");
    h.state.reviewVersion = "review-v2";
    const retry = await review(h);
    assert.equal(retry.status, 200);
    assert.equal(h.aiCalls(CAPS_PATH).length, 2, "capabilities fetched again after the mismatch");
    assert.equal(h.state.calls.puts.at(-1).review_version, "review-v2");
  });
});

test("review: another request already saved a better review -> the stored one is returned under its id", async () => {
  await withHarness(async (h) => {
    const stored = { fit_score: 80, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: ["kept"] };
    h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: { ...REVIEW, flags: { degraded: true } } });
    h.state.putStatus = { status: 200, body: { success: true, data: { review_id: REVIEW_ID, replaced: false, degraded: false, result: stored } } };
    const response = await review(h);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { review_id: REVIEW_ID, document_revision: 2, review: stored, jd_hash: "", job_id: null });
  });
});

test("review: a written review is returned as produced (replaced: true or no flag at all)", async () => {
  for (const data of [{ review_id: REVIEW_ID, replaced: true }, { review_id: REVIEW_ID }]) {
    await withHarness(async (h) => {
      h.state.putStatus = { status: 200, body: { success: true, data } };
      assert.deepEqual((await (await review(h)).json()).data.review, REVIEW);
    });
  }
});

test("internal calls carry the request id (resume-service and ai-service)", async () => {
  await withHarness(async (h) => {
    await review(h);
    const resumeIds = h.state.calls.resume.map((c) => c.requestId);
    assert.ok(resumeIds.length >= 3 && resumeIds.every((id) => id === "req-test-1"), JSON.stringify(resumeIds));
    for (const call of h.state.calls.ai) assert.equal(call.requestId, "req-test-1", call.path);
  });
  await withHarness(async (h) => {
    await h.post(`/documents/${DOC}/rewrite`, { revision: 2, target: { type: "scalar" }, ui_language: "en" });
    assert.equal(h.aiCalls("/api/resume/rewrite")[0].requestId, "req-test-1");
    await h.get("/quota");
  });
});

const USER_DATA = new RegExp(`${DOC}|11111111-1111-4111-8111-111111111111|Test User`);

test("consent-check failures are logged without user data; the answer stays 503 consent_unavailable", async () => {
  await withHarness(async (h) => { // parse: consent endpoint failing
    h.state.consentStatus = 500;
    assert.equal((await (await h.upload()).json()).code, "consent_unavailable");
    const logged = h.state.logs.join("\n");
    assert.match(logged, /resume-service/);
    assert.match(logged, /500/);
    assert.doesNotMatch(logged, USER_DATA);
  });
  await withHarness(async (h) => { // review: document / consent load failing
    h.state.docStatus = 500;
    assert.equal((await (await review(h)).json()).code, "consent_unavailable");
    const logged = h.state.logs.join("\n");
    assert.match(logged, /resume-service/);
    assert.doesNotMatch(logged, USER_DATA);
  });
});

test("a network failure towards resume-service is logged as a warning (call and error name) without user data", async () => {
  await withHarness(async (h) => {
    process.env.RESUME_SERVICE_URL = await deadUrl();
    assert.equal((await (await h.upload()).json()).code, "consent_unavailable");
    const logged = h.state.logs.join("\n");
    assert.match(logged, /resume-service/);
    assert.match(logged, /consent/);
    assert.match(logged, /call failed/);
    assert.doesNotMatch(logged, USER_DATA);
  });
});
