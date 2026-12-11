// The JD extraction worker. Flags and boot order need no database; the rest runs on a real Postgres (own schema).
const test = require("node:test");
const assert = require("node:assert/strict");

const skip = !process.env.TEST_DATABASE_URL;
const SKILLS = "/api/jd/skills";

test("flags off: runOnce answers disabled and never touches the database", async () => {
  const { createJdWorker } = require("../src/cv-studio/jd-extraction-worker");
  const pool = { query: () => { throw new Error("database touched"); }, connect: () => { throw new Error("database touched"); } };
  const worker = createJdWorker({ pool, logger: {}, deps: {} });
  for (const [studio, flag] of [[undefined, "true"], ["true", undefined], ["true", "false"], ["false", "true"]]) {
    for (const [key, value] of [["CV_STUDIO_ENABLED", studio], ["CV_STUDIO_JD_WORKER_ENABLED", flag]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    assert.equal(await worker.runOnce(), "disabled");
  }
  delete process.env.CV_STUDIO_ENABLED;
  delete process.env.CV_STUDIO_JD_WORKER_ENABLED;
});

test("boot starts service, then consumer, then worker", async () => {
  const { boot } = require("../src/server");
  const order = [];
  const service = { pool: {}, logger: {}, start: async () => order.push("service") };
  const createEventConsumer = () => ({ start: async () => order.push("consumer"), stop: async () => {} });
  const createJdWorker = () => ({ start: () => order.push("worker"), stop: async () => {} });
  await boot(service, { createEventConsumer, createJdWorker });
  assert.deepStrictEqual(order, ["service", "consumer", "worker"]);
});

test("worker on Postgres", { skip }, async (t) => {
  const { startSqlEnv } = require("../test-support/jd-sql-env");
  const { buildJobContent } = require("../src/cv-studio/job-content");
  const { jobFixture } = require("../test-support/fake-job-service");
  const env = await startSqlEnv();
  t.after(() => env.stop());
  const { h } = env;
  const seconds = async (n) => Number((await env.value("SELECT EXTRACT(EPOCH FROM lease_until - now()) AS s FROM job_skill_extractions WHERE job_id = $1", [require("../test-support/jd-sql-env").jobId(n)])).s);
  const days = () => env.value("SELECT calls, reclaims FROM job_skill_worker_days WHERE day = current_date");

  await t.test("extracts a pending job: ready row, one AI call with the job text, then idle", async () => {
    await env.reset();
    const job = await env.addJob(1);
    const worker = env.worker();
    assert.equal(await worker.runOnce(), "ready");
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.extractor_version, row.lease_token, row.attempts], ["ready", "jdx-v1", null, 1]);
    assert.equal(JSON.parse(h.aiCalls(SKILLS)[0].raw).jd_text, buildJobContent(job));
    assert.equal((await days()).calls, 1);
    assert.equal(await worker.runOnce(), "idle");
    assert.equal(h.aiCalls(SKILLS).length, 1);
  });

  await t.test("a job that is gone or no longer usable: the row is deleted, no AI", async () => {
    await env.reset();
    await env.addJob(1);
    await env.addJob(2);
    delete h.state.jobs[(await env.row(1)).job_id];
    h.state.jobs[(await env.row(2)).job_id].status = "Closed";
    assert.equal(await env.worker().runOnce(), "deleted");
    assert.equal(await env.worker().runOnce(), "deleted");
    assert.equal((await env.value("SELECT count(*)::int AS n FROM job_skill_extractions")).n, 0);
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });

  await t.test("live content too long: the row fails with the length code, no AI", async () => {
    await env.reset();
    const job = await env.addJob(1);
    h.state.jobs[job.id] = jobFixture({ id: job.id, description: "z".repeat(20001) });
    assert.equal(await env.worker().runOnce(), "failed");
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.error_code, row.lease_token], ["failed", "job_description_too_long", null]);
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });

  await t.test("job-service unavailable: the lease is released for about 60 s, nothing is spent", async () => {
    await env.reset();
    await env.addJob(1);
    h.state.jobStatus = 503;
    assert.equal(await env.worker().runOnce(), "job_unavailable");
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.lease_token, row.attempts], ["pending", null, 0]);
    assert.ok((await seconds(1)) > 50 && (await seconds(1)) <= 60);
    assert.equal(await env.worker().runOnce(), "idle");
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });

  await t.test("newest job first", async () => {
    await env.reset();
    await env.addJob(1, { updatedAt: "2026-01-01T00:00:00.000Z" });
    await env.addJob(2, { updatedAt: "2026-03-01T00:00:00.000Z" });
    assert.equal(await env.worker().runOnce(), "ready");
    assert.deepStrictEqual([(await env.row(1)).status, (await env.row(2)).status], ["pending", "ready"]);
  });

  await t.test("daily cap: the limit is checked before claiming and counted across calls", async () => {
    await env.reset();
    process.env.CV_STUDIO_JD_WORKER_DAILY_LIMIT = "1";
    await env.addJob(1);
    await env.addJob(2);
    const worker = env.worker();
    assert.equal(await worker.runOnce(), "ready");
    assert.equal(await worker.runOnce(), "daily_limit");
    assert.deepStrictEqual([(await env.row(1)).status, (await env.row(2)).status].sort(), ["pending", "ready"]);
    assert.equal(h.aiCalls(SKILLS).length, 1);
  });

  await t.test("R7: two workers in parallel with limit 2 and 3 rows -> exactly 2 AI calls", async () => {
    await env.reset();
    process.env.CV_STUDIO_JD_WORKER_DAILY_LIMIT = "2";
    for (const n of [1, 2, 3]) await env.addJob(n);
    const [a, b] = [env.worker(), env.worker()];
    const outcomes = [];
    for (let round = 0; round < 3; round += 1) outcomes.push(...(await Promise.all([a.runOnce(), b.runOnce()])));
    assert.equal(outcomes.filter((o) => o === "ready").length, 2);
    assert.equal(h.aiCalls(SKILLS).length, 2);
    assert.equal((await days()).calls, 2);
    assert.equal((await env.value("SELECT count(*)::int AS n FROM job_skill_extractions WHERE status = 'pending' AND lease_token IS NULL")).n, 1);
  });

  await t.test("R8: backoff 30 s, 120 s, then failed; every failure is an attempt", async () => {
    await env.reset();
    await env.addJob(1);
    h.state.ai[SKILLS] = () => ({ status: 500, body: {} });
    const worker = env.worker();
    const due = () => env.value("UPDATE job_skill_extractions SET lease_until = now() - interval '1 second'");
    assert.equal(await worker.runOnce(), "retry");
    let row = await env.row(1);
    assert.deepStrictEqual([row.status, row.attempts, row.lease_token], ["pending", 1, null]);
    assert.ok(Math.abs((await seconds(1)) - 30) < 5);
    assert.equal(await worker.runOnce(), "idle"); // not due yet
    await due();
    assert.equal(await worker.runOnce(), "retry");
    assert.ok(Math.abs((await seconds(1)) - 120) < 5);
    await due();
    assert.equal(await worker.runOnce(), "failed");
    row = await env.row(1);
    assert.deepStrictEqual([row.status, row.error_code, row.attempts, row.lease_until], ["failed", "extraction_failed", 3, null]);
    assert.equal(h.aiCalls(SKILLS).length, 3);
  });

  await t.test("a degraded answer is never stored as ready: it counts as a failed attempt", async () => {
    await env.reset();
    await env.addJob(1);
    h.state.jdDegraded = true;
    assert.equal(await env.worker().runOnce(), "degraded");
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.result, row.extractor_version, row.attempts], ["pending", null, null, 1]);
  });

  await t.test("a reclaimed lease is counted and logged; a crashed row with 3 attempts fails without AI", async () => {
    await env.reset();
    await env.addJob(1);
    await env.value("UPDATE job_skill_extractions SET lease_token = gen_random_uuid(), lease_until = now() - interval '1 second'");
    assert.equal(await env.worker().runOnce(), "ready");
    assert.equal((await days()).reclaims, 1);
    assert.ok(h.state.logs.join("\n").includes("jd_lease_reclaimed"));
    await env.reset();
    await env.addJob(2);
    await env.value("UPDATE job_skill_extractions SET attempts = 3, lease_token = gen_random_uuid(), lease_until = now() - interval '1 second'");
    assert.equal(await env.worker().runOnce(), "failed");
    assert.equal(h.aiCalls(SKILLS).length, 0);
  });

  await t.test("start() polls until idle; stop() waits for the run in flight", async () => {
    await env.reset();
    await env.addJob(1);
    const worker = env.worker({ pollMs: 20 });
    worker.start();
    await env.waitFor(async () => (await env.row(1)).status === "ready");
    await worker.stop();
    assert.equal(h.aiCalls(SKILLS).length, 1);
  });
});
