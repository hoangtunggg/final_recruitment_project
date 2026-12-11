// job_skill_extractions against a real Postgres (own schema): event rules, constraints, claims, holder writes, backoff.
// Skipped without TEST_DATABASE_URL, e.g. TEST_DATABASE_URL=postgres://postgres:pg@127.0.0.1:55433/postgres
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const skip = !process.env.TEST_DATABASE_URL;
const ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const T1 = "2026-01-01T00:00:00.000Z";
const T2 = "2026-01-02T00:00:00.000Z";
const job = (over = {}) => ({
  id: ID, title: "Backend Engineer", description: "Build APIs for the platform team and more.", requirements: "Node.js, three years",
  skills: "node", status: "active", approvalStatus: "approved", updatedAt: T1, ...over,
});

test("job_skill_extractions store", { skip }, async (t) => {
  const { withTransaction } = require("@jobportal/service-kit");
  const { createTestSchema } = require("../test-support/pg-schema");
  const { jobFacts } = require("../src/cv-studio/job-content");
  const store = require("../src/cv-studio/jd-extraction-store");
  const { pool, drop } = await createTestSchema(process.env.TEST_DATABASE_URL);
  t.after(drop);
  const apply = (j, version = null) => withTransaction(pool, (client) => store.applyJobEvent(client, { ...jobFacts(j), version }));
  const reset = () => pool.query("TRUNCATE job_skill_extractions");
  const row = () => store.getRow(pool, ID);
  const makeReady = async (j = job(), version = "v1") => {
    await apply(j, version);
    const token = crypto.randomUUID();
    const claim = await store.claimNext(pool, { token });
    assert.ok(await store.saveReady(pool, { jobId: ID, token, hash: claim.contentHash, version, result: { title: "x" } }));
    return token;
  };

  await t.test("constraints reject inconsistent rows", async () => {
    const hash = "a".repeat(64);
    const insert = (cols, vals) => pool.query(`INSERT INTO job_skill_extractions(job_id, content_hash, ${cols}) VALUES ($1, $2, ${vals})`, [crypto.randomUUID(), hash]);
    await assert.rejects(insert("status", "'ready'"));
    await assert.rejects(insert("status, error_code", "'failed', NULL"));
    await assert.rejects(insert("lease_token", `'${crypto.randomUUID()}'`));
    await assert.rejects(pool.query("INSERT INTO job_skill_extractions(job_id, content_hash) VALUES ($1, 'xyz')", [crypto.randomUUID()]));
    await reset();
  });

  await t.test("rule 3: usable job inserts pending, unusable inserts nothing", async () => {
    assert.equal(await apply(job({ status: "inactive" })), "skipped_unusable");
    assert.equal(await row(), null);
    assert.equal(await apply(job()), "inserted");
    const r = await row();
    assert.equal(r.status, "pending");
    assert.equal(r.content_hash, jobFacts(job()).hash);
    assert.equal(r.attempts, 0);
  });

  await t.test("the same event twice leaves one identical pending row", async () => {
    const before = await row();
    assert.equal(await apply(job()), "touched");
    const after = await row();
    assert.deepEqual({ ...after, updated_at: 0 }, { ...before, updated_at: 0 });
  });

  await t.test("rule 2: too short / too long is failed with a code and never pending", async () => {
    assert.equal(await apply(job({ description: "", requirements: "", updatedAt: T2 })), "failed");
    const r = await row();
    assert.equal([r.status, r.error_code, r.attempts].join(), "failed,job_description_too_short,0");
    assert.equal(await apply(job({ description: "x".repeat(20001), updatedAt: "2026-01-03T00:00:00.000Z" })), "failed");
    assert.equal((await row()).error_code, "job_description_too_long");
    await reset();
  });

  await t.test("rule 1: an older event is ignored; a newer one repoints", async () => {
    await apply(job({ updatedAt: T2, description: "Second version of the posting, long enough to count." }));
    const second = await row();
    assert.equal(await apply(job({ updatedAt: T1 })), "ignored_older");
    assert.equal((await row()).content_hash, second.content_hash);
    assert.equal(await apply(job({ updatedAt: "2026-01-03T00:00:00.000Z" })), "repointed");
    assert.equal((await row()).content_hash, jobFacts(job()).hash);
    await reset();
  });

  await t.test("rule 4: status / image / contact changes touch nothing; content or version change resets a ready row", async () => {
    await makeReady();
    const ready = await row();
    assert.equal(await apply(job({ updatedAt: T2, status: "inactive", imageUrl: "b.png", contactEmail: "z@y.test" }), "v1"), "touched");
    const touched = await row();
    assert.equal(touched.status, "ready");
    assert.equal(touched.content_hash, ready.content_hash);
    assert.equal(new Date(touched.source_updated_at).toISOString(), T2);
    assert.equal(await apply(job({ updatedAt: "2026-01-03T00:00:00.000Z" }), "v2"), "repointed"); // extractor moved on
    const reset2 = await row();
    assert.equal([reset2.status, reset2.result, reset2.extractor_version, reset2.attempts].join(), "pending,,,0");
    await makeReady(job({ updatedAt: "2026-01-04T00:00:00.000Z" }), "v1");
    assert.equal(await apply(job({ updatedAt: "2026-01-05T00:00:00.000Z", description: "A different description that is long enough." }), "v1"), "repointed");
    assert.equal((await row()).status, "pending");
    await reset();
  });

  await t.test("a held lease survives a repoint; a free one is cleared", async () => {
    await apply(job());
    const token = crypto.randomUUID();
    await store.claimNext(pool, { token });
    await apply(job({ updatedAt: T2, description: "Changed text while somebody holds the lease." }));
    const held = await row();
    assert.equal(held.lease_token, token);
    assert.ok(held.lease_until);
    assert.equal(await store.saveReady(pool, { jobId: ID, token, hash: jobFacts(job()).hash, version: "v1", result: {} }), false);
    await reset();
  });

  await t.test("claimNext: newest first, SKIP LOCKED gives 3 distinct claims to 10 callers", async () => {
    for (let i = 0; i < 3; i += 1) {
      await apply(job({ id: `bbbbbbbb-bbbb-4bbb-8bbb-00000000000${i}`, updatedAt: `2026-02-0${i + 1}T00:00:00.000Z` }));
    }
    const claims = await Promise.all(Array.from({ length: 10 }, () => store.claimNext(pool, { token: crypto.randomUUID() })));
    const got = claims.filter(Boolean);
    assert.equal(got.length, 3);
    assert.equal(new Set(got.map((c) => c.jobId)).size, 3);
    assert.ok(got.every((c) => c.reclaimed === false));
    await reset();
  });

  await t.test("holder writes need the token and the hash", async () => {
    await apply(job());
    const token = crypto.randomUUID();
    const claim = await store.claimNext(pool, { token });
    const hash = claim.contentHash;
    assert.equal(await store.recordAttempt(pool, { jobId: ID, token: crypto.randomUUID(), hash }), null);
    assert.equal(await store.recordAttempt(pool, { jobId: ID, token, hash: "b".repeat(64) }), null);
    assert.equal(await store.recordAttempt(pool, { jobId: ID, token, hash }), 1);
    assert.equal(await store.saveReady(pool, { jobId: ID, token: crypto.randomUUID(), hash, version: "v1", result: {} }), false);
    assert.equal(await store.saveReady(pool, { jobId: ID, token, hash: "b".repeat(64), version: "v1", result: {} }), false);
    assert.equal(await store.saveReady(pool, { jobId: ID, token, hash, version: "v1", result: { ok: 1 } }), true);
    const r = await row();
    assert.equal([r.status, r.extractor_version, r.lease_token, r.lease_until].join(), "ready,v1,,");
    assert.deepEqual(r.result, { ok: 1 });
    await reset();
  });

  await t.test("afterFailure: backoff 30 s, 120 s, then failed", async () => {
    await apply(job());
    const waits = [];
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const token = crypto.randomUUID();
      const claim = await store.claimNext(pool, { token });
      assert.ok(claim, `claim ${attempt}`);
      assert.equal(await store.recordAttempt(pool, { jobId: ID, token, hash: claim.contentHash }), attempt);
      const outcome = await store.afterFailure(pool, { jobId: ID, token, hash: claim.contentHash });
      const r = await row();
      waits.push([outcome, r.lease_until && Math.round((new Date(r.lease_until) - Date.now()) / 1000)]);
      assert.equal(r.lease_token, null);
      if (attempt < 3) {
        assert.equal(await store.claimNext(pool, { token: crypto.randomUUID() }), null); // not due yet
        await pool.query("UPDATE job_skill_extractions SET lease_until = now() - interval '1 second'");
      }
    }
    assert.equal(waits[0][0], "pending");
    assert.ok(Math.abs(waits[0][1] - 30) <= 2, String(waits[0][1]));
    assert.ok(Math.abs(waits[1][1] - 120) <= 2, String(waits[1][1]));
    assert.deepEqual(waits[2], ["failed", null]);
    assert.equal((await row()).error_code, "extraction_failed");
    assert.equal(await store.afterFailure(pool, { jobId: ID, token: crypto.randomUUID(), hash: "b".repeat(64) }), "lost");
    await reset();
  });

  await t.test("release, repoint, markFailed, deleteLeased, deleteRow", async () => {
    await apply(job());
    let token = crypto.randomUUID();
    await store.claimNext(pool, { token });
    await store.release(pool, { jobId: ID, token, retryInSeconds: 60 });
    let r = await row();
    assert.equal([r.status, r.lease_token].join(), "pending,");
    assert.ok(new Date(r.lease_until) > Date.now());
    await pool.query("UPDATE job_skill_extractions SET lease_until = NULL");
    token = crypto.randomUUID();
    const claim = await store.claimNext(pool, { token });
    assert.equal(await store.repoint(pool, { jobId: ID, token, hash: claim.contentHash, updatedAt: T2 }), false); // same hash: not a repoint
    assert.equal(await store.markFailed(pool, { jobId: ID, token, hash: claim.contentHash, liveHash: "c".repeat(64), code: "job_description_too_long" }), true);
    r = await row();
    assert.equal([r.status, r.error_code, r.content_hash[0], r.lease_token].join(), "failed,job_description_too_long,c,");
    await apply(job({ updatedAt: "2026-03-01T00:00:00.000Z", description: "Fresh content long enough to extract skills from." }));
    token = crypto.randomUUID();
    const fresh = await store.claimNext(pool, { token });
    assert.equal(await store.deleteLeased(pool, { jobId: ID, token: crypto.randomUUID(), hash: fresh.contentHash }), false);
    assert.equal(await store.deleteLeased(pool, { jobId: ID, token, hash: fresh.contentHash }), true);
    await apply(job());
    assert.equal(await store.deleteRow(pool, ID), true);
    assert.equal(await store.deleteRow(pool, ID), false);
  });
});
