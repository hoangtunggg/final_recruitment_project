// Review fixes of phase 08 that need a real Postgres (own schema): jsonb key order and jd_hash, attempts that were never
// sent, failed rows re-queued by a new extractor version, holder writes by hash, SKIP LOCKED, the version re-check.
// Skipped without TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const skip = !process.env.TEST_DATABASE_URL;
const SKILLS = "/api/jd/skills";
const busy = () => ({ status: 503, body: { error: "resume_busy" } });

test("phase 08 review fixes on Postgres", { skip }, async (t) => {
  const { startSqlEnv, jobId } = require("../test-support/jd-sql-env");
  const { jdAnswer, DOC, REVIEW_VERSION } = require("../test-support/cv-studio-harness");
  const { hashOf } = require("../test-support/jd-fixtures");
  const { jobFacts } = require("../test-support/jd-sql-env").facts;
  const { canonicalJd } = require("../src/cv-studio/jd-hash");
  const env = await startSqlEnv();
  t.after(() => env.stop());
  const { h, store, pool } = env;
  const jd = (body) => h.post("/jd", body).then(async (r) => ({ status: r.status, ...(await r.json()) }));
  const due = () => env.value("UPDATE job_skill_extractions SET lease_until = now() - interval '1 second' WHERE lease_token IS NULL");

  await t.test("H1: extraction, ready path, worker result, review and latest all carry one jd_hash", async () => {
    await env.reset();
    await env.addJob(1);
    h.state.persist = true;
    h.state.ai["/api/resume/review"] = () => ({ status: 200, body: { fit_score: 1, flags: { degraded: false }, review_version: REVIEW_VERSION, issues: [] } });
    const canonical = canonicalJd(jdAnswer(h.state).jd_structured).value;
    const expected = hashOf(jobId(1), canonical);
    const first = await jd({ job_id: jobId(1) });
    const second = await jd({ job_id: jobId(1) });
    assert.equal(first.data.jd_hash, expected);
    assert.equal(JSON.stringify(second.data), JSON.stringify(first.data));
    const stored = (await env.row(1)).result;
    assert.notDeepEqual(Object.keys(stored), Object.keys(canonical), "jsonb really reorders the keys");
    const review = await (await h.post(`/documents/${DOC}/review`, { revision: 2, ui_language: "en", job_id: jobId(1) })).json();
    assert.equal(review.data.jd_hash, expected);
    const [saved] = h.state.saved.values();
    h.state.latest = { ...saved, jd_hash: expected, job_id: jobId(1), current_revision: 2, review_version: REVIEW_VERSION, ui_language: "en", created_at: "2026-01-01T00:00:00Z" };
    const latest = await (await h.get(`/documents/${DOC}/reviews/latest?job_id=${jobId(1)}`)).json();
    assert.equal(latest.data.jd_status, "current");
    await env.reset();
    await env.addJob(2);
    assert.equal(await env.worker().runOnce(), "ready");
    assert.equal((await jd({ job_id: jobId(2) })).data.jd_hash, hashOf(jobId(2), canonical), "a worker-extracted job answers with the same hash");
  });

  await t.test("M1: three resume_busy answers do not use up the attempts; the next run extracts", async () => {
    await env.reset();
    await env.addJob(1);
    h.state.ai[SKILLS] = busy;
    const worker = env.worker();
    for (let n = 0; n < 4; n += 1) {
      assert.equal(await worker.runOnce(), "not_sent");
      assert.deepEqual([(await env.row(1)).attempts, (await env.row(1)).status, (await env.row(1)).lease_token], [0, "pending", null]);
      await due();
    }
    h.state.ai[SKILLS] = undefined;
    assert.equal(await worker.runOnce(), "ready");
    assert.deepEqual([h.usage.takes, (await env.value("SELECT calls FROM job_skill_worker_days")).calls], [0, 1], "no paid request, one counted worker call");
  });

  await t.test("M1: a failed row is re-queued by an event of a new extractor version (not by the same version)", async () => {
    await env.reset();
    const job = await env.addJob(1);
    h.state.ai[SKILLS] = () => ({ status: 500, body: {} });
    for (let n = 0; n < 3; n += 1) { await env.worker().runOnce(); await due(); }
    let row = await env.row(1);
    assert.deepEqual([row.status, row.error_code, row.extractor_version], ["failed", "extraction_failed", "jdx-v1"]);
    assert.equal(await store.applyJobEvent(pool, { ...jobFacts(job), version: "jdx-v1" }), "touched");
    assert.equal((await env.row(1)).status, "failed");
    assert.equal(await store.applyJobEvent(pool, { ...jobFacts(job), version: "jdx-v2" }), "repointed");
    row = await env.row(1);
    assert.deepEqual([row.status, row.attempts, row.error_code, row.extractor_version], ["pending", 0, null, null]);
    await env.reset();
    const long = await env.addJob(3, { description: "z".repeat(20001) });
    assert.equal((await env.row(3)).status, "failed");
    assert.equal(await store.applyJobEvent(pool, { ...jobFacts(long), version: "jdx-v2" }), "failed", "a length failure stays failed");
  });

  await t.test("M03: a worker whose extractor version changed during the call discards its answer", async () => {
    await env.reset();
    await env.addJob(1);
    assert.equal(await env.worker({ peekVersion: () => "jdx-v2" }).runOnce(), "discarded");
    const row = await env.row(1);
    assert.deepEqual([row.status, row.result, row.lease_token], ["pending", null, null]);
  });

  await t.test("L7: the worker bounds the capabilities call by the JD time budget", async () => {
    await env.reset();
    await env.addJob(1);
    const seen = [];
    const getVersion = async (...args) => { seen.push(args); return { version: "jdx-v1" }; };
    await env.worker({ getVersion }).runOnce();
    assert.equal(seen[0][2], 3000);
  });

  await t.test("M14: a caller does not wait for a row another transaction has locked (SKIP LOCKED), and two callers get two rows", async () => {
    await env.reset();
    await env.addJob(1, { updatedAt: "2026-03-01T00:00:00.000Z" });
    await env.addJob(2, { updatedAt: "2026-02-01T00:00:00.000Z" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT 1 FROM job_skill_extractions WHERE job_id = $1 FOR UPDATE", [jobId(1)]);
      const timeout = new Promise((resolve) => setTimeout(() => resolve("waited"), 1500));
      const claim = await Promise.race([store.claimNext(pool, { token: crypto.randomUUID() }), timeout]);
      assert.notEqual(claim, "waited", "claimNext waited for the locked row");
      assert.equal(claim.jobId, jobId(2));
    } finally { await client.query("ROLLBACK"); client.release(); }
    await env.reset();
    await env.addJob(1);
    await env.addJob(2);
    const claims = await Promise.all([store.claimNext(pool, { token: crypto.randomUUID() }), store.claimNext(pool, { token: crypto.randomUUID() })]);
    assert.deepEqual(claims.map((c) => c.jobId).sort(), [jobId(1), jobId(2)]);
  });

  await t.test("L3: markFailed and deleteLeased match the claimed hash: a re-pointed row is left alone", async () => {
    await env.reset();
    const job = await env.addJob(1);
    const token = crypto.randomUUID();
    const claim = await store.claimNext(pool, { token });
    const changed = { ...job, updatedAt: "2026-02-01T00:00:00.000Z", description: "Newer content, long enough to be extracted from." };
    await store.applyJobEvent(pool, { ...jobFacts(changed), version: null });
    const fresh = (await env.row(1)).content_hash;
    assert.notEqual(fresh, claim.contentHash);
    const stale = { jobId: jobId(1), token, hash: claim.contentHash };
    assert.equal(await store.markFailed(pool, { ...stale, liveHash: "e".repeat(64), code: "job_description_too_long" }), false);
    assert.equal(await store.deleteLeased(pool, stale), false);
    const row = await env.row(1);
    assert.deepEqual([row.status, row.content_hash], ["pending", fresh]);
    assert.equal(await store.markFailed(pool, { jobId: jobId(1), token, hash: fresh, liveHash: "e".repeat(64), code: "job_description_too_long" }), true);
    assert.equal(await store.deleteLeased(pool, { jobId: jobId(1), token: crypto.randomUUID(), hash: "e".repeat(64) }), false);
  });

  await t.test("L3: a worker that sees the live content too long while an event re-pointed the row leaves it alone", async () => {
    await env.reset();
    const job = await env.addJob(1);
    const changed = { ...job, updatedAt: "2026-02-01T00:00:00.000Z", description: "Newer content, long enough to be extracted from." };
    const fetch = async () => { await store.applyJobEvent(pool, { ...jobFacts(changed), version: null }); return { job: { ...job, description: "z".repeat(20001) } }; };
    assert.equal(await env.worker({ fetch }).runOnce(), "discarded");
    const row = await env.row(1);
    assert.deepEqual([row.status, row.error_code, row.lease_token, row.content_hash], ["pending", null, null, jobFacts(changed).hash]);
  });

  await t.test("L3: a worker that sees the job gone while an event re-pointed the row keeps the row and frees the lease", async () => {
    await env.reset();
    const job = await env.addJob(1);
    const changed = { ...job, updatedAt: "2026-02-01T00:00:00.000Z", description: "Newer content, long enough to be extracted from." };
    const fetch = async () => { await store.applyJobEvent(pool, { ...jobFacts(changed), version: null }); return { notFound: true }; };
    assert.equal(await env.worker({ fetch }).runOnce(), "discarded");
    const row = await env.row(1);
    assert.deepEqual([row.status, row.lease_token], ["pending", null]);
  });
});
