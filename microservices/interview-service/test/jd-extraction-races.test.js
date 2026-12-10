// Races between requests, the worker and job events (R1-R5, R9) on a real Postgres. Skipped without TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");

const skip = !process.env.TEST_DATABASE_URL;
const SKILLS = "/api/jd/skills";
const json = async (response) => ({ status: response.status, ...(await response.json()) });

test("JD extraction races", { skip }, async (t) => {
  const { startSqlEnv, jobId } = require("../test-support/jd-sql-env");
  const { jdAnswer } = require("../test-support/cv-studio-harness");
  const { jobFixture } = require("../test-support/fake-job-service");
  const { jobFacts } = require("../src/cv-studio/job-content");
  const { withTransaction } = require("@jobportal/service-kit");
  const { jobEventHandlers } = require("../src/cv-studio/job-events");
  const env = await startSqlEnv();
  t.after(() => env.stop());
  const { h, waitFor } = env;
  const ID = jobId(1);
  const latch = () => { let open; const promise = new Promise((resolve) => { open = resolve; }); return { promise, open }; };
  const held = (gate) => async () => { await gate.promise; return { status: 200, body: jdAnswer(h.state) }; };
  const calls = () => h.aiCalls(SKILLS).length;
  const event = (type, payload, extra = {}) => ({ id: "e", type, source: "job-service", aggregateId: payload.id || payload.jobId, payload, ...extra });
  const handlers = jobEventHandlers({ peekVersion: () => null });
  const fire = (type, payload) => withTransaction(env.pool, (client) => handlers[type](client, event(type, payload))); // as the consumer runs it

  await t.test("R1: two requests for one job -> one AI call, 409 for the other, then the result is free", async () => {
    await env.reset();
    await env.addJob(1);
    const gate = latch();
    h.state.ai[SKILLS] = held(gate);
    const first = h.post("/jd", { job_id: ID });
    await waitFor(() => calls() === 1);
    const second = await json(await h.post("/jd", { job_id: ID }));
    assert.deepStrictEqual([second.status, second.code], [409, "jd_processing"]);
    gate.open();
    assert.equal((await first).status, 200);
    assert.equal((await h.post("/jd", { job_id: ID })).status, 200);
    assert.equal(calls(), 1);
    assert.equal(h.usage.used, 1);
  });

  await t.test("R2: worker holds the lease -> request 409, then free; request holds -> worker idle", async () => {
    await env.reset();
    await env.addJob(1);
    const gate = latch();
    h.state.ai[SKILLS] = held(gate);
    const working = env.worker().runOnce();
    await waitFor(() => calls() === 1);
    assert.equal((await json(await h.post("/jd", { job_id: ID }))).code, "jd_processing");
    gate.open();
    assert.equal(await working, "ready");
    assert.equal((await h.post("/jd", { job_id: ID })).status, 200);
    assert.equal(calls(), 1);
    assert.equal(h.usage.used, 0);

    await env.reset();
    await env.addJob(1);
    const second = latch();
    h.state.ai[SKILLS] = held(second);
    const request = h.post("/jd", { job_id: ID });
    await waitFor(() => calls() === 1);
    assert.equal(await env.worker().runOnce(), "idle");
    second.open();
    assert.equal((await request).status, 200);
    assert.equal(calls(), 1);
  });

  await t.test("R3: the job changes during extraction -> the result is discarded and the row points at the new content", async () => {
    await env.reset();
    await env.addJob(1);
    const changed = jobFixture({ id: ID, description: "A completely different description of the role.", updatedAt: "2026-02-01T00:00:00.000Z" });
    h.state.ai[SKILLS] = async () => {
      await fire("job.updated", changed);
      return { status: 200, body: jdAnswer(h.state) };
    };
    const result = await json(await h.post("/jd", { job_id: ID }));
    assert.deepStrictEqual([result.status, result.code], [409, "jd_processing"]);
    const row = await env.row(1);
    assert.deepStrictEqual([row.status, row.result, row.content_hash, row.lease_token], ["pending", null, jobFacts(changed).hash, null]);

    // Worker variant: the fake job-service already serves new content -> repointed, no AI.
    await env.reset();
    await env.addJob(1);
    h.state.jobs[ID] = changed;
    assert.equal(await env.worker().runOnce(), "repointed");
    assert.equal(calls(), 0);
    const repointed = await env.row(1);
    assert.deepStrictEqual([repointed.status, repointed.content_hash, repointed.attempts, repointed.lease_token], ["pending", jobFacts(changed).hash, 0, null]);
    assert.equal(await env.worker().runOnce(), "ready");
  });

  await t.test("R4: an expired lease is reclaimed; the first holder's save fails; two AI calls, one ready row", async () => {
    await env.reset();
    await env.addJob(1);
    const gate = latch();
    let n = 0;
    h.state.ai[SKILLS] = async () => { n += 1; if (n === 1) await gate.promise; return { status: 200, body: jdAnswer(h.state) }; };
    const slow = h.post("/jd", { job_id: ID });
    await waitFor(() => calls() === 1);
    await env.value("UPDATE job_skill_extractions SET lease_until = now() - interval '1 second'");
    assert.equal(await env.worker().runOnce(), "ready");
    gate.open();
    assert.equal((await json(await slow)).code, "jd_processing");
    assert.equal(calls(), 2);
    assert.equal((await env.value("SELECT reclaims FROM job_skill_worker_days WHERE day = current_date")).reclaims, 1);
    assert.deepStrictEqual((await env.pool.query("SELECT status FROM job_skill_extractions")).rows, [{ status: "ready" }]);
  });

  await t.test("R5: events are idempotent, ordered by updatedAt, and only content changes cost AI", async () => {
    await env.reset();
    const job = jobFixture({ id: ID });
    await fire("job.created", job);
    const once = (await env.row(1));
    await fire("job.created", job);
    assert.deepStrictEqual(await env.row(1), once);
    assert.equal((await env.value("SELECT count(*)::int AS n FROM job_skill_extractions")).n, 1);

    h.state.jobs[ID] = job;
    assert.equal(await env.worker().runOnce(), "ready");
    for (const over of [{ imageUrl: "x.png" }, { status: "Closed" }, { contactEmail: "other@example.com", contactPhone: "1" }]) {
      await fire("job.updated", { ...job, ...over, updatedAt: new Date(Date.parse(job.updatedAt) + 1000).toISOString() });
    }
    assert.equal((await env.row(1)).status, "ready");
    assert.equal(await env.worker().runOnce(), "idle");
    assert.equal(calls(), 1);

    await env.reset();
    const t1 = jobFixture({ id: ID, description: "The older description of this job.", updatedAt: "2026-01-01T00:00:00.000Z" });
    const t2 = jobFixture({ id: ID, description: "The newer description of this job.", updatedAt: "2026-01-02T00:00:00.000Z" });
    await fire("job.updated", t2);
    await fire("job.updated", t1);
    assert.equal((await env.row(1)).content_hash, jobFacts(t2).hash);

    await env.reset();
    await fire("job.created", job);
    await fire("job.deleted", { jobId: ID });
    assert.equal(await env.row(1), null);
    await fire("job.updated", job);
    assert.ok(await env.row(1)); // late event: recreated, the worker finds out
    assert.equal(await env.worker().runOnce(), "deleted");
    assert.equal(calls(), 0);
  });

  await t.test("R9: no job text or contact data in any table, in the AI request (contacts) or in the logs", async () => {
    await env.reset();
    const MARK = "DESCMARKER-7731";
    const mark = (over) => ({ description: `${MARK} builds payment APIs for a retail platform.`, contactEmail: "leak-email@example.com", contactPhone: "0987000111", ...over });
    await env.addJob(1, mark());
    await env.addJob(2, mark());
    assert.equal((await json(await h.post("/jd", { job_id: jobId(2) }))).status, 200);
    assert.equal(await env.worker().runOnce(), "ready");
    assert.equal(calls(), 2);
    for (const call of h.aiCalls(SKILLS)) {
      assert.ok(call.raw.includes(MARK));
      assert.ok(!call.raw.includes("leak-email") && !call.raw.includes("0987000111"));
    }
    const { rows: tables } = await env.pool.query("SELECT tablename FROM pg_tables WHERE schemaname = current_schema()");
    let dump = "";
    for (const { tablename } of tables) dump += (await env.pool.query(`SELECT row_to_json(t)::text AS r FROM "${tablename}" t`)).rows.map((r) => r.r).join("\n");
    const logs = h.state.logs.join("\n");
    for (const secret of [MARK, "leak-email", "0987000111", "retail platform"]) {
      assert.ok(!dump.includes(secret), `table dump contains ${secret}`);
      assert.ok(!logs.includes(secret), `logs contain ${secret}`);
    }
  });
});
