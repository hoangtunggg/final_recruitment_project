// GET /cv-studio/documents/:id/reviews/latest: validation, owner, document_stale, jd_status; never an LLM call, consent or quota.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, USER } = require("../test-support/cv-studio-harness");
const { jobFixture, JOB_ID } = require("../test-support/fake-job-service");
const { seedReadyJob } = require("../test-support/jd-fixtures");
const { resetCapabilitiesCache } = require("../src/cv-studio/ai-json-client");

const H = "c".repeat(64);
const stored = (over = {}) => ({
  review_id: "33333333-3333-4333-8333-333333333333", document_revision: 2, current_revision: 2, jd_hash: H, job_id: null, review_version: "review-v1",
  ui_language: "en", degraded: false, created_at: "2026-01-02T00:00:00.000Z", result: { fit_score: 70 }, ...over,
});

async function withHarness(run, options) {
  const h = await startHarness(options);
  try { await run(h); } finally { await h.stop(); }
}
const latest = async (h, query, id = DOC) => {
  const response = await h.get(`/documents/${id}/reviews/latest?${new URLSearchParams(query)}`);
  return { status: response.status, ...(await response.json()) };
};
const codes = (r) => [r.status, r.code];

test("latest: exactly one of job_id / jd_hash, valid ids and language, else 400 without any upstream call", async () => {
  await withHarness(async (h) => {
    for (const query of [{}, { job_id: JOB_ID, jd_hash: H }, { job_id: "nope" }, { jd_hash: "abc" }, { jd_hash: "" }, { jd_hash: H, ui_language: "fr" }]) {
      assert.deepStrictEqual(codes(await latest(h, query)), [400, "invalid_request"], JSON.stringify(query));
    }
    assert.deepStrictEqual(codes(await latest(h, { jd_hash: H }, "not-a-uuid")), [404, "document_not_found"]);
    assert.equal(h.state.calls.resume.length + h.state.calls.ai.length + h.state.calls.jobs.length, 0);
  });
});

test("latest: studio or JD flag off -> 404", async () => {
  await withHarness(async (h) => assert.deepStrictEqual(codes(await latest(h, { jd_hash: H })), [404, "cv_studio_disabled"]), { enabled: false });
  await withHarness(async (h) => assert.deepStrictEqual(codes(await latest(h, { jd_hash: H })), [404, "cv_studio_jd_disabled"]), { jd: false });
});

test("latest: owner check and not-found answers are relayed; resume-service down -> 503 review_unavailable", async () => {
  await withHarness(async (h) => {
    h.state.latestDoc404 = true;
    assert.deepStrictEqual(codes(await latest(h, { jd_hash: H })), [404, "document_not_found"]);
    h.state.latestDoc404 = false;
    assert.deepStrictEqual(codes(await latest(h, { jd_hash: H })), [404, "review_not_found"]);
    h.state.latestStatus = 500;
    assert.deepStrictEqual(codes(await latest(h, { jd_hash: H })), [503, "review_unavailable"]);
  });
});

test("latest: asks resume-service with the user id from the session; no consent call, no quota, no ai POST", async () => {
  await withHarness(async (h) => {
    h.state.latest = stored({ job_id: JOB_ID });
    seedReadyJob(h);
    const result = await latest(h, { job_id: JOB_ID, ui_language: "en" });
    assert.equal(result.status, 200);
    const [call] = h.state.calls.resume;
    assert.equal(h.state.calls.resume.length, 1);
    assert.match(call.path, /\/internal\/studio\/reviews\/latest$/);
    const query = new URLSearchParams(call.query);
    assert.deepStrictEqual([query.get("user_id"), query.get("document_id"), query.get("job_id"), query.get("jd_hash"), query.get("ui_language")], [USER, DOC, JOB_ID, null, "en"]);
    assert.equal(call.token, "svc-token");
    assert.deepStrictEqual(h.state.calls.ai.filter((c) => c.method === "POST"), []);
    assert.equal(h.usage.takes, 0);
  });
});

test("latest: answer drops current_revision and adds document_stale + jd_status", async () => {
  await withHarness(async (h) => {
    const { hash } = seedReadyJob(h);
    h.state.latest = stored({ jd_hash: hash, job_id: JOB_ID, document_revision: 1, current_revision: 2 });
    const result = await latest(h, { job_id: JOB_ID });
    const { current_revision: _dropped, ...rest } = stored({ jd_hash: hash, job_id: JOB_ID, document_revision: 1 });
    assert.deepStrictEqual(result.data, { ...rest, document_stale: true, jd_status: "current" });
    h.state.latest = stored({ jd_hash: hash, job_id: JOB_ID });
    assert.equal((await latest(h, { job_id: JOB_ID })).data.document_stale, false);
  });
});

test("latest: jd_status current / stale / unknown for a job review (the job is re-fetched every time)", async () => {
  await withHarness(async (h) => {
    const { hash } = seedReadyJob(h);
    h.state.latest = stored({ jd_hash: hash, job_id: JOB_ID });
    assert.equal((await latest(h, { jd_hash: hash })).data.jd_status, "current");
    const fetched = h.state.calls.jobs.length;
    h.state.latest = stored({ jd_hash: "d".repeat(64), job_id: JOB_ID });
    assert.equal((await latest(h, { job_id: JOB_ID })).data.jd_status, "stale");
    assert.equal(h.state.calls.jobs.length, fetched + 1);
    h.state.latest = stored({ jd_hash: hash, job_id: JOB_ID });
    h.state.jobStatus = 503;
    assert.equal((await latest(h, { job_id: JOB_ID })).data.jd_status, "unknown", "job-service error");
    h.state.jobStatus = null;
    h.state.jobs[JOB_ID] = jobFixture({ status: "inactive" });
    assert.equal((await latest(h, { job_id: JOB_ID })).data.jd_status, "unknown", "unusable");
    seedReadyJob(h, jobFixture(), { row: { status: "pending", result: null, extractor_version: null } });
    assert.equal((await latest(h, { job_id: JOB_ID })).data.jd_status, "unknown", "not ready");
    seedReadyJob(h);
    h.state.capabilitiesStatus = 500;
    resetCapabilitiesCache();
    h.state.latest = stored({ jd_hash: hash, job_id: JOB_ID });
    assert.equal((await latest(h, { job_id: JOB_ID })).data.jd_status, "unknown", "extractor version unknown");
    assert.deepStrictEqual(h.state.calls.ai.filter((c) => c.method === "POST"), []);
  });
});

test("latest: pasted review is current for its own hash; a review without JD has jd_status null", async () => {
  await withHarness(async (h) => {
    h.state.latest = stored({ jd_hash: H, job_id: null });
    assert.equal((await latest(h, { jd_hash: H })).data.jd_status, "current");
    assert.equal(h.state.calls.jobs.length, 0);
    h.state.latest = stored({ jd_hash: "", job_id: null });
    assert.strictEqual((await latest(h, { jd_hash: H })).data.jd_status, null);
  });
});
