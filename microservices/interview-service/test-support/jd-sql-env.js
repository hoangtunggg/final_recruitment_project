// SQL test environment for the JD worker / race tests: the real store on an own schema, the CV Studio router with the
// real store, fake resume / ai / job services, and a worker factory wired to them. Needs TEST_DATABASE_URL.
const util = require("node:util");
const { createTestSchema } = require("./pg-schema");
const { startHarness, fakeUsage } = require("./cv-studio-harness");
const { jobFixture } = require("./fake-job-service");
const { jobFacts } = require("../src/cv-studio/job-content");

const jobId = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const waitFor = async (check, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return; await new Promise((resolve) => setTimeout(resolve, 10)); }
  throw new Error("waitFor timed out");
};

async function startSqlEnv() {
  const store = require("../src/cv-studio/jd-extraction-store");
  const { createJdWorker } = require("../src/cv-studio/jd-extraction-worker");
  const schema = await createTestSchema(process.env.TEST_DATABASE_URL);
  const h = await startHarness({ store, pool: schema.pool, usage: fakeUsage() });
  process.env.CV_STUDIO_JD_TIMEOUT_MS = "3000";
  process.env.CV_STUDIO_JD_WORKER_ENABLED = "true";
  delete process.env.CV_STUDIO_JD_WORKER_DAILY_LIMIT;
  const record = (...args) => h.state.logs.push(util.inspect(args, { depth: 8, maxStringLength: null }));
  const logger = { warn: record, error: record, info: record, debug: record };
  const env = {
    h, store, pool: schema.pool, logger, waitFor,
    worker: (deps = {}) => createJdWorker({ pool: schema.pool, logger, deps }),
    // A job the fake job-service serves, with its pending row as the consumer would have written it.
    async addJob(n, over = {}) {
      const job = jobFixture({ id: jobId(n), ...over });
      h.state.jobs[job.id] = job;
      await store.applyJobEvent(schema.pool, { ...jobFacts(job), version: null });
      return job;
    },
    row: (n) => store.getRow(schema.pool, jobId(n)),
    value: async (sql, params) => (await schema.pool.query(sql, params)).rows[0],
    async reset() {
      await schema.pool.query("DELETE FROM job_skill_extractions; DELETE FROM job_skill_worker_days; DELETE FROM processed_events");
      Object.assign(h.state, { jobs: {}, jobStatus: null, jdDegraded: false, ai: {}, onAi: null, logs: [] });
      h.state.calls.ai.length = 0; h.state.calls.jobs.length = 0;
      h.usage.used = 0; h.usage.takes = 0; h.usage.refunds = 0;
      delete process.env.CV_STUDIO_JD_WORKER_DAILY_LIMIT;
    },
    async stop() { await h.stop(); await schema.drop(); },
  };
  return env;
}

module.exports = { startSqlEnv, jobId, waitFor, facts: { jobFacts } };
