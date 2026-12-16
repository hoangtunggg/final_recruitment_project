// Spec 021 US6 (T041) on a REAL Postgres (needs TEST_DATABASE_URL; skipped otherwise): migration 008, the worker and the request path
// saving catalog_version with the result, and every place that clears a result clearing it too.
const test = require("node:test");
const assert = require("node:assert/strict");

const skip = !process.env.TEST_DATABASE_URL;
const SKILLS = "/api/jd/skills";

test("catalog_version on Postgres", { skip }, async (t) => {
  const { startSqlEnv, jobId } = require("../test-support/jd-sql-env");
  const { startCatalogService, ID_A, ID_B } = require("../test-support/fake-skill-catalog-service");
  const { jobFixture } = require("../test-support/fake-job-service");
  const { jdAnswer } = require("../test-support/cv-studio-harness");
  const { jobFacts } = require("../src/cv-studio/job-content");
  const env = await startSqlEnv();
  const catalog = await startCatalogService();
  t.after(async () => { await catalog.stop(); await env.stop(); });
  const { h } = env;
  const answer = (version) => { h.state.ai[SKILLS] = () => ({ status: 200, body: { ...jdAnswer(h.state), catalog_version: version } }); };
  const readyWith = async (version = ID_A) => {
    await env.reset();
    catalog.calls.length = 0;
    catalog.set({ on: true, published: ID_A });
    answer(version);
    const job = await env.addJob(1);
    assert.equal(await env.worker().runOnce(), "ready");
    return job;
  };

  await t.test("migration 008: a nullable column that only takes a sha256", async () => {
    const column = await env.value("SELECT is_nullable FROM information_schema.columns WHERE table_name = 'job_skill_extractions' AND column_name = 'catalog_version'");
    assert.equal(column.is_nullable, "YES");
    await env.reset();
    await env.addJob(1);
    await assert.rejects(env.pool.query("UPDATE job_skill_extractions SET catalog_version = 'v1'"), { code: "23514" });
  });

  await t.test("worker: the snapshot goes to ai-service and the version it answers is stored with the ready result", async () => {
    await readyWith();
    assert.equal(JSON.parse(h.aiCalls(SKILLS)[0].raw).skill_catalog.version, ID_A);
    assert.equal(catalog.calls.length, 1);
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.catalog_version], ["ready", ID_A]);
  });

  await t.test("flag off: nothing is sent, nothing is asked of user-service, the column stays empty", async () => {
    await env.reset();
    catalog.calls.length = 0;
    catalog.set({ on: false, published: ID_A });
    await env.addJob(1);
    assert.equal(await env.worker().runOnce(), "ready");
    assert.deepStrictEqual(Object.keys(JSON.parse(h.aiCalls(SKILLS)[0].raw)), ["jd_text"]);
    assert.equal(catalog.calls.length, 0);
    assert.equal((await env.row(1)).catalog_version, null);
  });

  await t.test("catalog unreadable: the attempt is given back and the job stays pending for a later retry", async () => {
    await env.reset();
    catalog.status = 500;
    catalog.set({ on: true, published: ID_B });
    await env.addJob(1);
    assert.equal(await env.worker().runOnce(), "not_sent");
    assert.equal(h.aiCalls(SKILLS).length, 0);
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.attempts, row.lease_token], ["pending", 0, null]);
    catalog.status = null;
  });

  await t.test("a result that is cleared (job text changed, job too long) loses its catalog_version with it", async () => {
    const job = await readyWith();
    h.state.jobs[job.id] = jobFixture({ id: job.id, description: "A different job description, long enough to be a real one." });
    await env.store.applyJobEvent(env.pool, { ...jobFacts(h.state.jobs[job.id]), version: null });
    let row = await env.row(1);
    assert.deepStrictEqual([row.status, row.result, row.catalog_version], ["pending", null, null]);
    await readyWith();
    h.state.jobs[jobId(1)] = jobFixture({ id: jobId(1), description: "z".repeat(20001) });
    await env.store.applyJobEvent(env.pool, { ...jobFacts(h.state.jobs[jobId(1)]), version: null });
    row = await env.row(1);
    assert.deepStrictEqual([row.status, row.catalog_version], ["failed", null]);
  });

  await t.test("request path: a ready row of the current version is served as before and keeps the version it has", async () => {
    await readyWith();
    const before = h.aiCalls(SKILLS).length;
    const response = await h.post("/jd", { job_id: jobId(1) });
    assert.equal(response.status, 200);
    assert.equal(h.aiCalls(SKILLS).length, before, "free: no new AI call");
    assert.equal((await env.row(1)).catalog_version, ID_A);
  });
});
