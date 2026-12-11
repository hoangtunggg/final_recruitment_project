// review-freshness: pure classify() and jdStatus() with a resolver that may fail; it never throws.
const test = require("node:test");
const assert = require("node:assert/strict");
const { classify, jdStatus } = require("../src/cv-studio/review-freshness");

const A = "a".repeat(64);
const B = "b".repeat(64);
const JOB = "44444444-4444-4444-8444-444444444444";
const ready = (jdHash) => async () => ({ state: "ready", jdHash, jd: {}, version: "v" });

test("classify: empty review hash -> null; equal -> current; different -> stale; no expectation -> unknown", () => {
  assert.strictEqual(classify({ reviewJdHash: "", expectedJdHash: A }), null);
  assert.strictEqual(classify({ reviewJdHash: A, expectedJdHash: A }), "current");
  assert.strictEqual(classify({ reviewJdHash: A, expectedJdHash: B }), "stale");
  assert.strictEqual(classify({ reviewJdHash: A, expectedJdHash: null }), "unknown");
  assert.strictEqual(classify({ reviewJdHash: A, expectedJdHash: undefined }), "unknown");
});

test("jdStatus: a review without JD is null and never resolves a job", async () => {
  const resolveJobJd = async () => { throw new Error("must not be called"); };
  assert.strictEqual(await jdStatus({ jd_hash: "", job_id: null }, { requestedJdHash: A, resolveJobJd }), null);
});

test("jdStatus: job review compares with the CURRENT hash of the job", async () => {
  const review = { jd_hash: A, job_id: JOB };
  assert.strictEqual(await jdStatus(review, { resolveJobJd: ready(A) }), "current");
  assert.strictEqual(await jdStatus(review, { resolveJobJd: ready(B) }), "stale");
  let asked = null;
  await jdStatus(review, { requestedJdHash: B, resolveJobJd: async (id) => { asked = id; return { state: "ready", jdHash: A }; } });
  assert.strictEqual(asked, JOB);
});

test("jdStatus: job-service error, unusable, too long, not ready, no capabilities, throw -> unknown", async () => {
  const review = { jd_hash: A, job_id: JOB };
  const answers = [
    { failure: { status: 503 } }, { state: "unusable" }, { state: "too_long", code: "job_description_too_long" }, { state: "not_ready" }, { aborted: true }, null, undefined,
  ];
  for (const answer of answers) {
    assert.strictEqual(await jdStatus(review, { resolveJobJd: async () => answer }), "unknown", JSON.stringify(answer));
  }
  assert.strictEqual(await jdStatus(review, { resolveJobJd: async () => { throw new Error("boom"); } }), "unknown");
  assert.strictEqual(await jdStatus(review, { resolveJobJd: () => { throw new Error("sync boom"); } }), "unknown");
});

test("jdStatus: pasted review compares the requested hash (default: its own)", async () => {
  const review = { jd_hash: A, job_id: null };
  const resolveJobJd = async () => { throw new Error("pasted never resolves a job"); };
  assert.strictEqual(await jdStatus(review, { requestedJdHash: A, resolveJobJd }), "current");
  assert.strictEqual(await jdStatus(review, { requestedJdHash: B, resolveJobJd }), "stale");
  assert.strictEqual(await jdStatus(review, { resolveJobJd }), "current");
});
