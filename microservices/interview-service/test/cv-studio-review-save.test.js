// POST /cv-studio/documents/:id/review: the save step (consent / revision races, failed saves, stored row kept).
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, REVIEW_VERSION, REVIEW_ID } = require("../test-support/cv-studio-harness");

const REVIEW = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] };
const BODY = { revision: 2, ui_language: "en" };
const REVIEW_PATH = "/api/resume/review";

async function withHarness(run, options) {
  const h = await startHarness(options);
  h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: REVIEW });
  try { await run(h); } finally { await h.stop(); }
}
const review = (h, body = BODY) => h.post(`/documents/${DOC}/review`, body);

test("review: consent revoked during the AI call -> PUT 403 is passed through, review not returned", async () => {
  await withHarness(async (h) => {
    h.state.onAi = (path) => { if (path === REVIEW_PATH) h.state.granted = false; };
    const response = await review(h);
    assert.equal(response.status, 403);
    const text = await response.text();
    assert.match(text, /consent_required/);
    assert.doesNotMatch(text, /fit_score/);
  });
});

test("review: document edited during the AI call -> PUT 409 is passed through, review not returned", async () => {
  await withHarness(async (h) => {
    h.state.onAi = (path) => { if (path === REVIEW_PATH) h.state.revision = 3; };
    const response = await review(h);
    assert.equal(response.status, 409);
    assert.doesNotMatch(await response.text(), /fit_score/);
  });
});

test("review: other save error, consent and revision still valid -> review returned with review_id null", async () => {
  await withHarness(async (h) => {
    h.state.putStatus = { status: 500, body: { success: false } };
    const response = await review(h);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { review_id: null, document_revision: 2, review: REVIEW, jd_hash: "", job_id: null });
  });
  await withHarness(async (h) => {
    h.state.putNetworkError = true;
    const response = await review(h);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.review_id, null);
  });
});

test("review: save error and the re-check shows revoked consent, a new revision, or nothing -> no review", async () => {
  await withHarness(async (h) => {
    h.state.putStatus = { status: 500, body: {} };
    h.state.onAi = (path) => { if (path === REVIEW_PATH) h.state.granted = false; };
    const response = await review(h);
    assert.equal(response.status, 403);
    assert.doesNotMatch(await response.text(), /fit_score/);
  });
  await withHarness(async (h) => {
    h.state.putStatus = { status: 500, body: {} };
    h.state.onAi = (path) => { if (path === REVIEW_PATH) h.state.revision = 3; };
    const response = await review(h);
    assert.equal(response.status, 409);
    assert.doesNotMatch(await response.text(), /fit_score/);
  });
  await withHarness(async (h) => {
    h.state.putStatus = { status: 500, body: {} };
    h.state.onAi = (path) => { if (path === REVIEW_PATH) h.state.docStatus = 500; };
    const response = await review(h);
    assert.equal(response.status, 503);
    assert.doesNotMatch(await response.text(), /fit_score/);
  });
});
