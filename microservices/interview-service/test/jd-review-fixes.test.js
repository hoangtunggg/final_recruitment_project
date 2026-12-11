// Review fixes of phase 08 on the request path (in-memory store that round-trips results like jsonb): stable jd_hash,
// attempts that were never sent, consent re-checks, lease handling, job id check, version-bound free path, time budget.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, jdAnswer, DOC, REVIEW_VERSION, JD_VERSION } = require("../test-support/cv-studio-harness");
const { jobFixture, JOB_ID, OTHER_JOB_ID } = require("../test-support/fake-job-service");
const { jobFacts } = require("../src/cv-studio/job-content");

const SKILLS = "/api/jd/skills";
const REVIEW_PATH = "/api/resume/review";
const REVIEW = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] };
const busy = () => ({ status: 503, body: { error: "resume_busy" } });

async function withJob(run, options) {
  const h = await startHarness(options);
  h.state.jobs[JOB_ID] = jobFixture();
  h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: REVIEW });
  try { await run(h); } finally { await h.stop(); }
}
const jd = async (h, body = { job_id: JOB_ID }) => { const r = await h.post("/jd", body); return { status: r.status, ...(await r.json()) }; };
const row = (h) => h.store.rows.get(JOB_ID);

test("H1: the hash is the same from extraction, from the ready path, from a review and from latest (jsonb key order)", async () => {
  await withJob(async (h) => {
    h.state.persist = true;
    const first = await jd(h);
    const second = await jd(h);
    assert.equal(first.status, 200);
    assert.equal(JSON.stringify(second.data), JSON.stringify(first.data), "same bytes, same key order");
    assert.notDeepEqual(Object.keys(row(h).result), Object.keys(first.data.jd_structured));
    const review = await (await h.post(`/documents/${DOC}/review`, { revision: 2, ui_language: "en", job_id: JOB_ID })).json();
    assert.equal(review.data.jd_hash, first.data.jd_hash);
    const [saved] = h.state.saved.values();
    h.state.latest = { ...saved, jd_hash: first.data.jd_hash, job_id: JOB_ID, current_revision: 2, review_version: REVIEW_VERSION, ui_language: "en", created_at: "2026-01-02T00:00:00.000Z" };
    const latest = await (await h.get(`/documents/${DOC}/reviews/latest?job_id=${JOB_ID}`)).json();
    assert.equal(latest.data.jd_status, "current");
    assert.equal(h.aiCalls(SKILLS).length, 1);
  });
});

test("H1: a result that became ready between the read and the claim is also answered in canonical order", async () => {
  await withJob(async (h) => {
    const seeded = h.store.seed(JOB_ID, { status: "ready", content_hash: jobFacts(h.state.jobs[JOB_ID]).hash, extractor_version: JD_VERSION, result: jdAnswer(h.state).jd_structured });
    const first = await jd(h);
    h.store.getRow = async () => null; // the free path misses, claimJob answers "ready"
    const raced = await jd(h);
    assert.notDeepEqual(Object.keys(seeded.result), Object.keys(first.data.jd_structured));
    assert.equal(JSON.stringify(raced.data), JSON.stringify(first.data));
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });
});

test("M1: attempts that were never sent are not counted: three resume_busy answers leave attempts at 0", async () => {
  await withJob(async (h) => {
    h.state.ai[SKILLS] = busy;
    for (let n = 0; n < 3; n += 1) {
      assert.equal((await jd(h)).status, 503);
      assert.deepEqual([row(h).attempts, row(h).lease_token], [0, null]);
    }
    h.state.ai[SKILLS] = undefined;
    assert.equal((await jd(h)).status, 200);
    assert.equal(h.usage.used, 1);
    assert.equal(h.usage.refunds, 3);
  });
});

test("M1: an answer that was sent and failed does count", async () => {
  await withJob(async (h) => {
    h.state.ai[SKILLS] = () => ({ status: 500, body: {} });
    await jd(h);
    assert.equal(row(h).attempts, 1);
  });
});

test("L1: the lease is lost after the quota was taken: the quota is refunded and the lease released", async () => {
  await withJob(async (h) => {
    h.store.recordAttempt = async () => null;
    const result = await jd(h);
    assert.deepEqual([result.status, result.code], [409, "jd_processing"]);
    assert.deepEqual([h.usage.used, h.usage.refunds, row(h).lease_token], [0, 1, null]);
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });
});

test("M04 / L2: consent revoked during a job extraction withholds the result (ready and degraded)", async () => {
  for (const degraded of [false, true]) {
    await withJob(async (h) => {
      h.state.jdDegraded = degraded;
      h.state.onAi = (path) => { if (path === SKILLS) h.state.granted = false; };
      const result = await jd(h);
      assert.deepEqual([result.status, result.code], [403, "consent_required"], `degraded ${degraded}`);
      assert.equal(h.usage.used, 1);
    });
  }
});

test("M29: a job-service answer for another job id is job_unavailable, nothing is spent", async () => {
  await withJob(async (h) => {
    h.state.jobs[JOB_ID] = jobFixture({ id: OTHER_JOB_ID });
    const result = await jd(h);
    assert.deepEqual([result.status, result.code], [503, "job_unavailable"]);
    assert.equal(h.aiCalls(SKILLS).length + h.usage.takes, 0);
  });
});

test("M32: a ready result of an older extractor version is not free; it is extracted again", async () => {
  await withJob(async (h) => {
    h.store.seed(JOB_ID, { status: "ready", content_hash: jobFacts(h.state.jobs[JOB_ID]).hash, extractor_version: "jdx-v0", result: jdAnswer(h.state).jd_structured });
    const result = await jd(h);
    assert.equal(result.status, 200);
    assert.deepEqual([h.aiCalls(SKILLS).length, h.usage.used, row(h).extractor_version], [1, 1, JD_VERSION]);
  });
});

test("L5: a request that takes over an expired lease is counted as a reclaim", async () => {
  await withJob(async (h) => {
    h.store.seed(JOB_ID, { content_hash: jobFacts(h.state.jobs[JOB_ID]).hash, lease_token: "crashed", lease_until: Date.now() - 1000 });
    assert.equal((await jd(h)).status, 200);
    assert.equal(h.workerUsage.reclaims, 1);
    await jd(h);
    assert.equal(h.workerUsage.reclaims, 1, "a plain claim is not a reclaim");
  });
});

test("L7: the capabilities call is bound by the JD time budget (CV_STUDIO_JD_TIMEOUT_MS)", async () => {
  const saved = [process.env.AI_JSON_TIMEOUT_MS, process.env.CV_STUDIO_JD_TIMEOUT_MS];
  await withJob(async (h) => {
    process.env.AI_JSON_TIMEOUT_MS = "5000";
    process.env.CV_STUDIO_JD_TIMEOUT_MS = "150";
    h.state.capabilitiesHang = true;
    const started = Date.now();
    const result = await jd(h);
    assert.deepEqual([result.status, result.code], [504, "ai_timeout"]);
    assert.ok(Date.now() - started < 2000);
  });
  [process.env.AI_JSON_TIMEOUT_MS, process.env.CV_STUDIO_JD_TIMEOUT_MS] = saved;
});
