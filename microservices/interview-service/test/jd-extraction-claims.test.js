// claimJob (request path) and the worker daily cap against a real Postgres (own schema); skipped without TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const skip = !process.env.TEST_DATABASE_URL;
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const H1 = "1".repeat(64);
const H2 = "2".repeat(64);
const T1 = "2026-01-01T00:00:00.000Z";
const T2 = "2026-01-02T00:00:00.000Z";

test("claimJob and jd-worker-usage", { skip }, async (t) => {
  const { createTestSchema } = require("../test-support/pg-schema");
  const store = require("../src/cv-studio/jd-extraction-store");
  const usage = require("../src/cv-studio/jd-worker-usage");
  const { pool, drop } = await createTestSchema(process.env.TEST_DATABASE_URL);
  t.after(drop);
  const claim = (over = {}) => store.claimJob(pool, { jobId: ID, hash: H1, version: "v1", updatedAt: T1, token: crypto.randomUUID(), ...over });

  await t.test("first claim wins, the second is busy, an expired lease can be taken (reclaimed)", async () => {
    const first = await claim();
    assert.deepEqual(first, { state: "claimed", reclaimed: false });
    assert.deepEqual(await claim(), { state: "busy" });
    await pool.query("UPDATE job_skill_extractions SET lease_until = now() - interval '1 second'");
    assert.deepEqual(await claim(), { state: "claimed", reclaimed: true });
  });

  await t.test("ready result with the live hash and version is served; another version or hash is re-claimed", async () => {
    const token = crypto.randomUUID();
    await pool.query("UPDATE job_skill_extractions SET lease_token=$1", [token]);
    assert.equal(await store.saveReady(pool, { jobId: ID, token, hash: H1, version: "v1", result: { a: 1 } }), true);
    assert.deepEqual(await claim(), { state: "ready", result: { a: 1 } });
    assert.equal((await claim({ version: "v2" })).state, "claimed");
    await pool.query("UPDATE job_skill_extractions SET lease_token=NULL, lease_until=NULL");
    const other = await claim({ hash: H2, updatedAt: T2 });
    assert.equal(other.state, "claimed");
    const r = await store.getRow(pool, ID);
    assert.equal([r.content_hash === H2, r.status, r.attempts].join(), "true,pending,0");
  });

  await t.test("a fetch older than the newest event is outdated; concurrent claims give exactly one holder", async () => {
    await pool.query("UPDATE job_skill_extractions SET lease_token=NULL, lease_until=NULL");
    assert.deepEqual(await claim({ hash: H1, updatedAt: T1 }), { state: "outdated" });
    await pool.query("DELETE FROM job_skill_extractions");
    const results = await Promise.all(Array.from({ length: 8 }, () => claim()));
    assert.equal(results.filter((r) => r.state === "claimed").length, 1);
    assert.equal(results.filter((r) => r.state === "busy").length, 7);
  });

  await t.test("worker daily cap is atomic; refund and reclaim counter", async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => usage.take(pool, 2)));
    assert.equal(results.filter(Boolean).length, 2);
    assert.equal(await usage.hasBudget(pool, 2), false);
    await usage.refund(pool);
    assert.equal(await usage.hasBudget(pool, 2), true);
    await usage.countReclaim(pool);
    const { rows } = await pool.query("SELECT calls, reclaims FROM job_skill_worker_days WHERE day = current_date");
    assert.deepEqual(rows[0], { calls: 1, reclaims: 1 });
    assert.equal(await usage.take(pool, 0), false);
    assert.equal(usage.dailyLimit(), 250);
  });
});
