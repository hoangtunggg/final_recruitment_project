// Internal "latest review by job_id or jd_hash" lookup (phase 08) and the job_id -> jd_hash rule of the review PUT.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { studioRouter } = require("../src/studio/studio-router");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { validResume, EXTRACTION, user } = kit;
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });
const H1 = "a".repeat(64);
const H2 = "b".repeat(64);
const JOB = "44444444-4444-4444-8444-444444444444";

test("review PUT: job_id needs a non-empty jd_hash; latest query is validated before the database", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    const base = { user_id: kit.uuid(), document_id: kit.uuid(), document_revision: 1, jd_hash: "", job_id: JOB, review_version: "rv", ui_language: "vi", degraded: false, result: {} };
    const put = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: base });
    assert.deepStrictEqual([put.status, put.body.code], [400, "invalid_request"]);
    const q = (extra) => `/internal/studio/reviews/latest?${new URLSearchParams({ user_id: kit.uuid(), document_id: kit.uuid(), ...extra })}`;
    assert.equal((await app.call("GET", q({ jd_hash: H1 }))).status, 401);
    for (const extra of [{}, { job_id: JOB, jd_hash: H1 }, { job_id: "nope" }, { jd_hash: "abc" }, { jd_hash: H1, ui_language: "fr" }]) {
      const res = await app.call("GET", q(extra), { internal: true });
      assert.deepStrictEqual([res.status, res.body.code], [400, "invalid_request"], JSON.stringify(extra));
    }
    const bad = await app.call("GET", `/internal/studio/reviews/latest?user_id=x&document_id=${kit.uuid()}&jd_hash=${H1}`, { internal: true });
    assert.equal(bad.status, 400);
  } finally { await app.close(); }
});

test("internal latest review: by job_id and by jd_hash, newest revision, owner, language", sql, async () => {
  const db = await kit.createSchema();
  const app = await kit.startApp(studioRouter(db.pool));
  try {
    const u = user();
    await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v1" } });
    const doc = (await app.call("POST", "/studio/documents", { as: u, body: { title: "CV", content: validResume(), extraction_info: EXTRACTION } })).body.data;
    const save = (patch) => app.call("PUT", "/internal/studio/reviews", { internal: true, body: { user_id: u.id, document_id: doc.id, document_revision: 1, jd_hash: "", job_id: null, review_version: "rv-1", ui_language: "vi", degraded: false, result: { fit_score: 1 }, ...patch } });
    const latest = (extra, userId = u.id, id = doc.id) => app.call("GET", `/internal/studio/reviews/latest?${new URLSearchParams({ user_id: userId, document_id: id, ...extra })}`, { internal: true });
    assert.deepStrictEqual([(await latest({ job_id: JOB })).status, (await latest({ job_id: JOB })).body.code], [404, "review_not_found"]);
    const byJob = await save({ jd_hash: H1, job_id: JOB, result: { fit_score: 2 } });
    await save({ jd_hash: H2, job_id: null, result: { fit_score: 3 } });
    const found = (await latest({ job_id: JOB })).body.data;
    assert.deepStrictEqual(found, { review_id: byJob.body.data.review_id, document_revision: 1, current_revision: 1, jd_hash: H1, job_id: JOB, review_version: "rv-1", ui_language: "vi", degraded: false, created_at: found.created_at, result: { fit_score: 2 } });
    const pasted = (await latest({ jd_hash: H2 })).body.data;
    assert.deepStrictEqual([pasted.job_id, pasted.result], [null, { fit_score: 3 }]);
    assert.equal((await latest({ jd_hash: H1 })).body.data.job_id, JOB);
    assert.equal((await latest({ job_id: JOB, ui_language: "en" })).status, 404);
    assert.equal((await latest({ job_id: "55555555-5555-4555-8555-555555555555" })).status, 404);
    assert.equal((await latest({ job_id: JOB }, kit.uuid())).status, 404, "other user");
    assert.equal((await latest({ job_id: JOB }, u.id, kit.uuid())).body.code, "document_not_found");
    await app.call("PUT", `/studio/documents/${doc.id}`, { as: u, body: { revision: 1, title: "CV", content: validResume("New") } });
    await save({ document_revision: 2, jd_hash: H1, job_id: JOB, result: { fit_score: 9 }, degraded: true });
    const newer = (await latest({ job_id: JOB })).body.data;
    assert.deepStrictEqual([newer.document_revision, newer.current_revision, newer.result.fit_score, newer.degraded], [2, 2, 9, true]);
    await app.call("DELETE", "/studio/consents/cv_studio", { as: u });
    assert.equal((await latest({ job_id: JOB })).status, 200, "reading needs no consent");
    await app.call("DELETE", `/studio/documents/${doc.id}`, { as: u });
    assert.equal((await latest({ job_id: JOB })).status, 404);
  } finally { await app.close(); await db.drop(); }
});
