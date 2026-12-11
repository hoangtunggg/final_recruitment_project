// Review and rewrite with a JD (job_id or pasted jd_structured): validation, job fetch on every path, jd_hash keying.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, USER, RESUME, REVIEW_VERSION, JD_VERSION } = require("../test-support/cv-studio-harness");
const { jobFixture, JOB_ID, OTHER_JOB_ID } = require("../test-support/fake-job-service");
const { seedReadyJob, hashOf } = require("../test-support/jd-fixtures");
const { jdHash } = require("../src/cv-studio/jd-hash");

const REVIEW = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] };
const REVIEW_PATH = "/api/resume/review";
const REWRITE_PATH = "/api/resume/rewrite";
const BODY = { revision: 2, ui_language: "en" };
const TARGET = { type: "scalar", field: "basics.summary" };
const PASTED_JD = { title: "QA", seniority: null, skills_required: [{ name: "Cypress", slug: null }], skills_nice_to_have: [], responsibilities: [], years_experience: { min: null, max: null } };

async function withHarness(run, options) {
  const h = await startHarness(options);
  h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: REVIEW });
  h.state.ai[REWRITE_PATH] = () => ({ status: 200, body: { variant: null, suggestion_status: "unavailable" } });
  try { await run(h); } finally { await h.stop(); }
}
const review = (h, extra = {}) => h.post(`/documents/${DOC}/review`, { ...BODY, ...extra });
const rewrite = (h, extra = {}) => h.post(`/documents/${DOC}/rewrite`, { revision: 2, target: TARGET, ui_language: "en", ...extra });
const json = async (response) => ({ status: response.status, ...(await response.json()) });
const upstream = (h, path = REVIEW_PATH) => JSON.parse(h.aiCalls(path).at(-1).raw);

test("review: job_id together with jd_structured, or malformed JD input -> 400 before any call", async () => {
  await withHarness(async (h) => {
    const bad = [{ job_id: JOB_ID, jd_structured: PASTED_JD }, { job_id: "nope" }, { jd_structured: "x" }, { jd_structured: { ...PASTED_JD, seniority: "god" } },
      { jd_structured: { ...PASTED_JD, skills_required: [{ name: "" }] } }, { jd_structured: [] }];
    for (const extra of bad) {
      const result = await json(await review(h, extra));
      const code = extra.job_id === undefined ? "invalid_jd" : "invalid_request"; // a bad jd_structured has its own code
      assert.deepStrictEqual([result.status, result.code], [400, code], JSON.stringify(extra));
    }
    assert.match((await json(await review(h, { jd_structured: { ...PASTED_JD, seniority: "god" } }))).error, /seniority/);
    assert.equal(h.state.calls.ai.length + h.state.calls.jobs.length + h.state.calls.resume.length, 0);
  });
});

test("review: JD flag off rejects a JD with 404 cv_studio_jd_disabled; a review without JD still works", async () => {
  await withHarness(async (h) => {
    for (const extra of [{ job_id: JOB_ID }, { jd_structured: PASTED_JD }]) {
      const result = await json(await review(h, extra));
      assert.deepStrictEqual([result.status, result.code], [404, "cv_studio_jd_disabled"]);
    }
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal((await review(h)).status, 200);
  }, { jd: false });
});

test("review: job without a ready current result -> 409 jd_not_ready, no quota, no review call", async () => {
  await withHarness(async (h) => {
    h.state.jobs[JOB_ID] = jobFixture();
    assert.deepStrictEqual((({ status, code }) => [status, code])(await json(await review(h, { job_id: JOB_ID }))), [409, "jd_not_ready"]);
    seedReadyJob(h, jobFixture({ description: "old description that has been edited since extraction" }), { row: { content_hash: "1".repeat(64) } });
    assert.equal((await json(await review(h, { job_id: JOB_ID }))).code, "jd_not_ready", "content changed after extraction");
    seedReadyJob(h, jobFixture(), { row: { extractor_version: "jdx-old" } });
    assert.equal((await json(await review(h, { job_id: JOB_ID }))).code, "jd_not_ready", "extractor version moved");
    seedReadyJob(h, jobFixture(), { row: { status: "pending", result: null, extractor_version: null } });
    assert.equal((await json(await review(h, { job_id: JOB_ID }))).code, "jd_not_ready", "still pending");
    assert.equal(h.aiCalls(REVIEW_PATH).length + h.aiCalls("/api/jd/skills").length, 0);
    assert.equal(h.usage.takes, 0);
    assert.equal(h.state.calls.puts.length, 0);
  });
});

test("review: job-service down -> 503 job_unavailable; unusable / unknown job -> 404; too long -> 422; none touch quota", async () => {
  await withHarness(async (h) => {
    seedReadyJob(h);
    h.state.jobStatus = 503;
    assert.deepStrictEqual((({ status, code }) => [status, code])(await json(await review(h, { job_id: JOB_ID }))), [503, "job_unavailable"]);
    h.state.jobStatus = null;
    h.state.jobs[JOB_ID] = jobFixture({ status: "inactive" });
    assert.deepStrictEqual((({ status, code }) => [status, code])(await json(await review(h, { job_id: JOB_ID }))), [404, "job_not_available"]);
    assert.equal((await json(await review(h, { job_id: OTHER_JOB_ID }))).code, "job_not_available");
    h.state.jobs[JOB_ID] = jobFixture({ description: "x".repeat(20001) });
    assert.deepStrictEqual((({ status, code }) => [status, code])(await json(await review(h, { job_id: JOB_ID }))), [422, "job_description_too_long"]);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("review with a job: canonical jd_structured upstream, PUT carries jd_hash + job_id, answer echoes them; no-JD body unchanged", async () => {
  await withHarness(async (h) => {
    const { jd, hash } = seedReadyJob(h);
    const result = await json(await review(h, { job_id: JOB_ID }));
    assert.equal(result.status, 200);
    assert.deepStrictEqual(upstream(h), { resume: RESUME, extraction_info: { source: "parsed" }, ui_language: "en", jd_structured: jd });
    const put = h.state.calls.puts[0];
    assert.deepStrictEqual([put.jd_hash, put.job_id, put.user_id, put.document_id], [hash, JOB_ID, USER, DOC]);
    assert.deepStrictEqual(result.data, { review_id: "33333333-3333-4333-8333-333333333333", document_revision: 2, review: REVIEW, jd_hash: hash, job_id: JOB_ID });
    assert.equal(h.usage.used, 1);
    await review(h);
    assert.deepStrictEqual(Object.keys(upstream(h)), ["resume", "extraction_info", "ui_language"]);
    assert.deepStrictEqual([h.state.calls.puts[1].jd_hash, h.state.calls.puts[1].job_id], ["", null]);
  });
});

test("review with a pasted jd_structured: canonical, pasted hash, job_id null, job-service untouched", async () => {
  await withHarness(async (h) => {
    const result = await json(await review(h, { jd_structured: PASTED_JD }));
    assert.equal(result.status, 200);
    assert.deepStrictEqual(upstream(h).jd_structured, PASTED_JD);
    const expected = jdHash({ source: "pasted", extractorVersion: JD_VERSION, jd: PASTED_JD });
    assert.deepStrictEqual([result.data.jd_hash, result.data.job_id], [expected, null]);
    assert.deepStrictEqual([h.state.calls.puts[0].jd_hash, h.state.calls.puts[0].job_id], [expected, null]);
    assert.equal(h.state.calls.jobs.length, 0);
  });
});

test("review: cached path still re-fetches the job (unusable now -> 404 even though a review is stored)", async () => {
  await withHarness(async (h) => {
    h.state.persist = true;
    seedReadyJob(h);
    assert.equal((await review(h, { job_id: JOB_ID })).status, 200);
    const again = await json(await review(h, { job_id: JOB_ID }));
    assert.equal(again.status, 200);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 1, "second answer comes from the stored review");
    assert.deepStrictEqual(h.state.calls.jobs, [JOB_ID, JOB_ID]);
    h.state.jobs[JOB_ID] = jobFixture({ status: "inactive" });
    assert.equal((await json(await review(h, { job_id: JOB_ID }))).code, "job_not_available");
    h.state.jobs[JOB_ID] = jobFixture();
    h.state.jobStatus = 503;
    assert.equal((await json(await review(h, { job_id: JOB_ID }))).code, "job_unavailable");
    assert.equal(h.aiCalls(REVIEW_PATH).length, 1);
  });
});

test("review: two jobs, or a job and a pasted JD, with the SAME jd_structured never share a review", async () => {
  await withHarness(async (h) => {
    h.state.persist = true;
    const first = seedReadyJob(h, jobFixture());
    const second = seedReadyJob(h, jobFixture({ id: OTHER_JOB_ID, title: "Another Backend Developer" }), { jd: first.jd });
    const hashes = [first.hash, second.hash, jdHash({ source: "pasted", extractorVersion: JD_VERSION, jd: first.jd })];
    assert.strictEqual(new Set(hashes).size, 3);
    const bodies = [{ job_id: JOB_ID }, { job_id: OTHER_JOB_ID }, { jd_structured: first.jd }];
    const ids = [];
    for (const body of bodies) {
      const result = await json(await review(h, body));
      ids.push(result.data.review_id);
    }
    assert.strictEqual(h.aiCalls(REVIEW_PATH).length, 3, "each source paid for its own review");
    assert.strictEqual(new Set(ids).size, 3);
    assert.deepStrictEqual(h.state.calls.puts.map((p) => p.jd_hash), hashes);
    for (const body of bodies) assert.equal((await review(h, body)).status, 200);
    assert.strictEqual(h.aiCalls(REVIEW_PATH).length, 3, "repeating each one is a cache hit");
    assert.equal(hashOf(OTHER_JOB_ID, first.jd), second.hash);
  });
});

test("rewrite: job_id / jd_structured give the same JD upstream; not ready -> 409; both -> 400; flag off -> 404; none -> null", async () => {
  await withHarness(async (h) => {
    h.state.jobs[JOB_ID] = jobFixture();
    assert.equal((await json(await rewrite(h, { job_id: JOB_ID }))).code, "jd_not_ready");
    assert.equal((await json(await rewrite(h, { job_id: JOB_ID, jd_structured: PASTED_JD }))).code, "invalid_request");
    assert.equal(h.aiCalls(REWRITE_PATH).length + h.usage.takes, 0);
    const { jd } = seedReadyJob(h);
    assert.equal((await rewrite(h, { job_id: JOB_ID })).status, 200);
    assert.deepStrictEqual(upstream(h, REWRITE_PATH), { resume: RESUME, target: TARGET, jd_structured: jd, ui_language: "en" });
    assert.equal((await rewrite(h, { jd_structured: PASTED_JD })).status, 200);
    assert.deepStrictEqual(upstream(h, REWRITE_PATH).jd_structured, PASTED_JD);
    assert.equal((await rewrite(h)).status, 200);
    assert.strictEqual(upstream(h, REWRITE_PATH).jd_structured, null);
  });
  await withHarness(async (h) => {
    assert.equal((await json(await rewrite(h, { job_id: JOB_ID }))).code, "cv_studio_jd_disabled");
    assert.equal(h.aiCalls(REWRITE_PATH).length, 0);
  }, { jd: false });
});
