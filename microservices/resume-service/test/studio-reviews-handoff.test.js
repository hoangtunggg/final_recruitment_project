// Internal "review by id" lookup for the interview handoff (phase 09): only the interview_handoff subtree leaves the service.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { setup } = require("../test-support/studio-fixture");
const { studioRouter } = require("../src/studio/studio-router");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { user } = kit;
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });
const MARKER = "SECRET_SUMMARY_MARKER";
const HANDOFF = { skills_strong: ["python"], skills_weak: ["sql"], skills_missing: ["docker"] };
const url = (id, userId) => `/internal/studio/reviews/${id}/handoff?${new URLSearchParams({ user_id: userId })}`;

test("handoff lookup: auth and uuid validation come before the database", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    assert.equal((await app.call("GET", url(kit.uuid(), kit.uuid()))).status, 401);
    for (const [id, userId] of [["nope", kit.uuid()], [kit.uuid(), "x"]]) {
      const res = await app.call("GET", url(id, userId), { internal: true });
      assert.deepStrictEqual([res.status, res.body.code], [400, "invalid_request"]);
    }
  } finally { await app.close(); }
});

test("handoff lookup: owner only, deleted document 404, only the interview_handoff subtree", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await s.grant(u);
    const doc = (await s.create(u)).body.data;
    const save = (result, version = "rv-1") => s.app.call("PUT", "/internal/studio/reviews", { internal: true, body: { user_id: u.id, document_id: doc.id, document_revision: 1, jd_hash: "", job_id: null, review_version: version, ui_language: "vi", degraded: false, result } });
    const reviewId = (await save({ summary: MARKER, fit_score: 7, interview_handoff: HANDOFF })).body.data.review_id;
    const noHandoff = (await save({ summary: MARKER }, "rv-2")).body.data.review_id;
    const found = await s.app.call("GET", url(reviewId, u.id), { internal: true });
    assert.equal(found.status, 200);
    assert.deepStrictEqual(found.body.data, { review_id: reviewId, document_id: doc.id, document_revision: 1, current_revision: 1, jd_hash: "", job_id: null, review_version: "rv-1", degraded: false, interview_handoff: HANDOFF });
    assert.ok(!JSON.stringify(found.body).includes(MARKER));
    assert.equal((await s.app.call("GET", url(reviewId, kit.uuid()), { internal: true })).body.code, "review_not_found");
    assert.equal((await s.app.call("GET", url(kit.uuid(), u.id), { internal: true })).status, 404);
    await s.app.call("PUT", `/studio/documents/${doc.id}`, { as: u, body: { revision: 1, title: "CV", content: kit.validResume("New") } });
    assert.equal((await s.app.call("GET", url(reviewId, u.id), { internal: true })).body.data.current_revision, 2);
    await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u });
    assert.equal((await s.app.call("GET", url(reviewId, u.id), { internal: true })).status, 200, "reading needs no consent");
    assert.equal((await s.app.call("GET", url(noHandoff, u.id), { internal: true })).body.data.interview_handoff, null);
    await s.app.call("DELETE", `/studio/documents/${doc.id}`, { as: u });
    assert.equal((await s.app.call("GET", url(reviewId, u.id), { internal: true })).status, 404);
  } finally { await s.close(); }
});
