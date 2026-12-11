// Review fixes on Postgres: migration 006 does not rely on the automatic constraint name and is rerunnable; the worker's
// attempts >= 3 path keeps the failed row's extractor version. Skipped without TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const skip = !process.env.TEST_DATABASE_URL;
const MIGRATION = fs.readFileSync(path.join(__dirname, "../migrations/006_job_skill_extractions_failed_version.sql"), "utf8");
const HASH = "a".repeat(64);
const insert = (status, version) => `INSERT INTO job_skill_extractions (job_id, content_hash, status, extractor_version, error_code, result)
  VALUES (gen_random_uuid(), '${HASH}', '${status}', ${version ? `'${version}'` : "NULL"}, ${status === "failed" ? "'extraction_failed'" : "NULL"}, ${status === "ready" ? "'{}'::jsonb" : "NULL"})`;

test("migration 006", { skip }, async (t) => {
  const { createTestSchema } = require("../test-support/pg-schema");
  const checks = async (pool) => (await pool.query(
    "SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'job_skill_extractions'::regclass AND contype = 'c'")).rows;
  const versionChecks = async (pool) => (await checks(pool)).filter((c) => c.def.includes("extractor_version"));

  await t.test("the old check is dropped whatever its name; the table ends with exactly one extractor_version check", async () => {
    for (const rename of [null, "some_other_name", "job_skill_extractions_check7"]) {
      const schema = await createTestSchema(process.env.TEST_DATABASE_URL, { files: ["004_cv_studio_usage.sql", "005_job_skill_extractions.sql"] });
      try {
        const { pool } = schema;
        const [old] = await versionChecks(pool);
        assert.ok(old.def.includes("extractor_version IS NOT NULL"), "005 has the strict check");
        if (rename) await pool.query(`ALTER TABLE job_skill_extractions RENAME CONSTRAINT ${old.conname} TO ${rename}`);
        await pool.query(MIGRATION);
        const after = await versionChecks(pool);
        assert.equal(after.length, 1, `${rename}: one version check left`);
        assert.ok(after[0].def.includes("<>") || after[0].def.includes("OR"), "the weaker check");
        await pool.query(insert("failed", "jdx-v1")); // fails under the old check
        await pool.query(insert("pending", null));
        await assert.rejects(pool.query(insert("ready", null)), /violates check constraint/);
      } finally { await schema.drop(); }
    }
  });

  await t.test("rerun on a database that already has 006: no error, same constraints, data kept", async () => {
    const schema = await createTestSchema(process.env.TEST_DATABASE_URL);
    try {
      const { pool } = schema;
      await pool.query(insert("failed", "jdx-v1"));
      const before = JSON.stringify(await checks(pool));
      await pool.query(MIGRATION);
      await pool.query(MIGRATION);
      assert.equal(JSON.stringify(await checks(pool)).length, before.length);
      assert.equal((await versionChecks(pool)).length, 1);
      assert.equal((await pool.query("SELECT 1 FROM job_skill_extractions WHERE extractor_version = 'jdx-v1'")).rowCount, 1);
    } finally { await schema.drop(); }
  });
});

test("worker attempts >= 3: the row stays failed with the version it was tried with", { skip }, async (t) => {
  const { startSqlEnv } = require("../test-support/jd-sql-env");
  const { jobFacts } = require("../src/cv-studio/job-content");
  const env = await startSqlEnv();
  t.after(() => env.stop());
  const { store, pool } = env;
  await env.reset();
  const job = await env.addJob(1);
  await env.value("UPDATE job_skill_extractions SET attempts = 3, lease_token = gen_random_uuid(), lease_until = now() - interval '1 second'");
  assert.equal(await env.worker({ peekVersion: () => "jdx-v1" }).runOnce(), "failed");
  const row = await env.row(1);
  assert.deepEqual([row.status, row.error_code, row.extractor_version, row.lease_token], ["failed", "extraction_failed", "jdx-v1", null]);
  assert.equal(await store.applyJobEvent(pool, { ...jobFacts(job), version: "jdx-v1" }), "touched", "same version, same content: stays failed");
  assert.equal((await env.row(1)).status, "failed");
  assert.equal(await store.applyJobEvent(pool, { ...jobFacts(job), version: "jdx-v2" }), "repointed", "a new version re-queues it");
  assert.equal((await env.row(1)).status, "pending");
  await env.value("UPDATE job_skill_extractions SET status = 'failed', error_code = 'extraction_failed', extractor_version = 'jdx-v1', attempts = 3");
  const changed = jobFacts({ ...job, description: `${job.description} and a real content change` });
  assert.equal(await store.applyJobEvent(pool, { ...changed, version: "jdx-v1" }), "repointed", "a content change re-queues it");
});
