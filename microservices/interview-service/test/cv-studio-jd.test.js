// POST /api/interviews/cv-studio/jd: validation, flag, consent, quota, pasted vs job, free ready results, failures.
// Fake resume-service, ai-service and job-service on 127.0.0.1; the job-extraction store is the in-memory twin.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, fakeUsage, jdAnswer, JD_VERSION } = require("../test-support/cv-studio-harness");
const { jobFixture, JOB_ID } = require("../test-support/fake-job-service");
const { buildJobContent, jobFacts } = require("../src/cv-studio/job-content");
const { jdHash, jobSource, canonicalJd } = require("../src/cv-studio/jd-hash");

const PASTED = "We need a backend engineer with Node.js and PostgreSQL experience for payment APIs.";
const SKILLS = "/api/jd/skills";

async function withHarness(run, options) {
  const h = await startHarness(options);
  try { await run(h); } finally { await h.stop(); }
}
const withJob = (run, options, job = jobFixture()) => withHarness(async (h) => { h.state.jobs[JOB_ID] = job; await run(h); }, options);
const json = async (response) => ({ status: response.status, ...(await response.json()) });
const quiet = (h) => { assert.equal(h.aiCalls(SKILLS).length, 0); assert.equal(h.usage.takes, 0); };

test("body must hold exactly one of job_id / jd_text; nothing is called", async () => {
  await withHarness(async (h) => {
    const bad = [{}, { job_id: JOB_ID, jd_text: PASTED }, { job_id: "nope" }, { jd_text: "short" }, { jd_text: 5 }, { jd_text: "x".repeat(20001) }, { job_id: null, jd_text: null }];
    for (const body of bad) {
      const result = await json(await h.post("/jd", body));
      assert.equal(result.status, 400, JSON.stringify(body).slice(0, 60));
      assert.equal(result.code, "invalid_request");
    }
    assert.equal(h.state.calls.ai.length + h.state.calls.jobs.length + h.state.calls.resume.length, 0);
  });
});

test("JD flag off: 404 cv_studio_jd_disabled before consent, AI or quota", async () => {
  await withHarness(async (h) => {
    const result = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.equal(result.status, 404);
    assert.equal(result.code, "cv_studio_jd_disabled");
    assert.equal(h.state.calls.ai.length + h.state.calls.resume.length, 0);
  }, { jd: false });
});

test("consent missing (403) or unverifiable (503) stops before any AI call or quota", async () => {
  await withHarness(async (h) => {
    h.state.granted = false;
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).code, "consent_required");
    h.state.granted = true;
    h.state.consentStatus = 500;
    const unavailable = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.deepStrictEqual([unavailable.status, unavailable.code], [503, "consent_unavailable"]);
    quiet(h);
  });
});

test("pasted JD: canonical structure, jd_hash formula, one quota unit, nothing stored", async () => {
  await withHarness(async (h) => {
    const result = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.equal(result.status, 200);
    const jd = canonicalJd(jdAnswer(h.state).jd_structured).value;
    assert.deepStrictEqual(result.data, { jd_structured: jd, job_id: null, jd_hash: jdHash({ source: "pasted", extractorVersion: JD_VERSION, jd }), degraded: false });
    assert.equal(h.aiCalls(SKILLS).length, 1);
    assert.deepStrictEqual(JSON.parse(h.aiCalls(SKILLS)[0].raw), { jd_text: PASTED });
    assert.equal(h.aiCalls(SKILLS)[0].token, "ai-token");
    assert.equal(h.usage.used, 1);
    assert.equal(h.store.rows.size, 0);
    assert.ok(!h.state.logs.join("\n").includes("payment APIs"));
  });
});

test("pasted JD: quota exhausted -> 429 without an AI call; AI busy / 404 refunds; AI error keeps the charge", async () => {
  await withHarness(async (h) => {
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).code, "cv_studio_quota_exceeded");
    assert.equal(h.aiCalls(SKILLS).length, 0);
  }, { usage: fakeUsage(3) });
  await withHarness(async (h) => {
    h.state.ai[SKILLS] = () => ({ status: 503, body: { error: "resume_busy" } });
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).status, 503);
    assert.equal(h.usage.used, 0);
    h.state.ai[SKILLS] = () => ({ status: 404, body: { error: "not_found" } });
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).status, 404);
    assert.equal(h.usage.used, 0);
    h.state.ai[SKILLS] = () => ({ status: 500, body: {} });
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).status, 502);
    assert.equal(h.usage.used, 1);
  });
});

test("a wrong extractor version or an invalid structure is refused (503 / 502), never cached", async () => {
  await withHarness(async (h) => {
    h.state.ai[SKILLS] = () => ({ status: 200, body: jdAnswer(h.state, { metadata: { jd_extractor_version: "jdx-other" } }) });
    const mismatch = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.deepStrictEqual([mismatch.status, mismatch.code], [503, "contract_version_mismatch"]);
    h.state.ai[SKILLS] = () => ({ status: 200, body: jdAnswer(h.state, { jd_structured: { seniority: "wizard" } }) });
    const invalid = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.deepStrictEqual([invalid.status, invalid.code], [502, "ai_bad_response"]);
  });
});

test("capabilities without jd_extractor_version: 503 contract_version_mismatch, no quota", async () => {
  await withHarness(async (h) => {
    h.state.jdVersion = null;
    const result = await json(await h.post("/jd", { jd_text: PASTED }));
    assert.deepStrictEqual([result.status, result.code], [503, "contract_version_mismatch"]);
    quiet(h);
  });
});

test("job: first request extracts (contact data never sent), the second is free and identical", async () => {
  await withJob(async (h) => {
    const first = await json(await h.post("/jd", { job_id: JOB_ID }));
    assert.equal(first.status, 200);
    assert.deepStrictEqual(JSON.parse(h.aiCalls(SKILLS)[0].raw), { jd_text: buildJobContent(jobFixture()) });
    assert.ok(!h.aiCalls(SKILLS)[0].raw.includes("hr-secret") && !h.aiCalls(SKILLS)[0].raw.includes("0900000000"));
    const jd = canonicalJd(jdAnswer(h.state).jd_structured).value;
    assert.deepStrictEqual(first.data, { jd_structured: jd, job_id: JOB_ID, jd_hash: jdHash({ source: jobSource(JOB_ID), extractorVersion: JD_VERSION, jd }), degraded: false });
    const row = h.store.rows.get(JOB_ID);
    assert.deepStrictEqual([row.status, row.content_hash, row.extractor_version, row.lease_token, row.attempts], ["ready", jobFacts(jobFixture()).hash, JD_VERSION, null, 1]);
    assert.equal(h.usage.used, 1);

    const second = await json(await h.post("/jd", { job_id: JOB_ID }));
    assert.deepStrictEqual(second.data, first.data);
    assert.equal(h.aiCalls(SKILLS).length, 1);
    assert.equal(h.usage.used, 1); // a ready result of the current version costs no quota
  });
});

test("job: changed job content is extracted again (one more quota unit)", async () => {
  await withJob(async (h) => {
    await h.post("/jd", { job_id: JOB_ID });
    h.state.jobs[JOB_ID] = jobFixture({ description: "Build and run payment APIs for a bank.", updatedAt: "2026-01-02T00:00:00.000Z" });
    assert.equal((await h.post("/jd", { job_id: JOB_ID })).status, 200);
    assert.equal(h.aiCalls(SKILLS).length, 2);
    assert.equal(h.usage.used, 2);
  });
});

test("job: job-service down -> 503 job_unavailable (never an old hash), no AI, no quota", async () => {
  await withJob(async (h) => {
    await h.post("/jd", { job_id: JOB_ID });
    h.state.jobStatus = 503;
    const result = await json(await h.post("/jd", { job_id: JOB_ID }));
    assert.deepStrictEqual([result.status, result.code], [503, "job_unavailable"]);
    assert.equal(h.aiCalls(SKILLS).length, 1);
    assert.equal(h.usage.used, 1);
  });
});

test("job: unknown, closed or unapproved -> 404 job_not_available; too short / too long -> 422 without quota", async () => {
  await withJob(async (h) => {
    const cases = [
      [{ status: "Closed" }, 404, "job_not_available"], [{ approvalStatus: "pending" }, 404, "job_not_available"],
      [{ description: "tiny", requirements: "", responsibilities: "", skills: "" , title: "x"}, 422, "job_description_too_short"],
      [{ description: "y".repeat(20001) }, 422, "job_description_too_long"],
    ];
    for (const [over, status, code] of cases) {
      h.state.jobs[JOB_ID] = jobFixture(over);
      const result = await json(await h.post("/jd", { job_id: JOB_ID }));
      assert.deepStrictEqual([result.status, result.code], [status, code], JSON.stringify(over).slice(0, 40));
    }
    delete h.state.jobs[JOB_ID];
    assert.equal((await json(await h.post("/jd", { job_id: JOB_ID }))).code, "job_not_available");
    quiet(h);
  });
});

test("job: another holder of the lease -> 409 jd_processing with retry_after_ms, no AI and no quota", async () => {
  await withJob(async (h) => {
    h.store.seed(JOB_ID, { content_hash: jobFacts(jobFixture()).hash, lease_token: "other", lease_until: Date.now() + 30000 });
    const result = await json(await h.post("/jd", { job_id: JOB_ID }));
    assert.deepStrictEqual([result.status, result.code, result.details], [409, "jd_processing", { retry_after_ms: 2000 }]);
    quiet(h);
  });
});

test("job: AI refusals release the lease; degraded answers are returned once and never stored as ready", async () => {
  await withJob(async (h) => {
    h.state.ai[SKILLS] = () => ({ status: 503, body: { error: "resume_busy" } });
    assert.equal((await h.post("/jd", { job_id: JOB_ID })).status, 503);
    assert.equal(h.usage.used, 0);
    assert.equal(h.store.rows.get(JOB_ID).lease_token, null);

    delete h.state.ai[SKILLS];
    h.state.jdDegraded = true;
    const degraded = await json(await h.post("/jd", { job_id: JOB_ID }));
    assert.equal(degraded.status, 200);
    assert.equal(degraded.data.degraded, true);
    const row = h.store.rows.get(JOB_ID);
    assert.deepStrictEqual([row.status, row.result, row.lease_token, row.attempts], ["pending", null, null, 1]); // the refused attempt did not count
    assert.equal(h.usage.used, 1);
    await h.post("/jd", { job_id: JOB_ID });
    assert.equal(h.aiCalls(SKILLS).length, 3); // not cached: every request asks again
  });
});

test("consent revoked while the AI works: the result is withheld (pasted)", async () => {
  await withHarness(async (h) => {
    h.state.ai[SKILLS] = () => { h.state.granted = false; return { status: 200, body: jdAnswer(h.state) }; };
    assert.equal((await json(await h.post("/jd", { jd_text: PASTED }))).code, "consent_required");
  });
});
