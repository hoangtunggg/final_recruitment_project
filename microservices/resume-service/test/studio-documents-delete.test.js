// Deleting documents and source CVs, through the real routes of both routers (studio and server.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { setup: setupStudio } = require("../test-support/studio-fixture");
const { router } = require("../src/server");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { user } = kit;

// Same fixture plus the full resume-service router (DELETE /api/resumes/:id) on its own server.
async function setup() {
  const s = await setupStudio();
  const full = await kit.startApp(router(s.pool));
  return { ...s, full, close: async () => { await full.close(); await s.close(); } };
}

test("delete clears content and title; deleting the source CV does it in the same transaction; unlinked survives", sql, async () => {
  const s = await setup();
  try {
    const a = user();
    await s.grant(a);
    const resumeId = await kit.insertResume(s.pool, a.id);
    const linked = (await s.create(a, { source_resume_id: resumeId, title: "Secret Name CV" })).body.data;
    const free = (await s.create(a, { title: "Free CV" })).body.data;
    const direct = (await s.create(a, { title: "Direct" })).body.data;
    for (const id of [linked.id, free.id]) await s.pool.query("INSERT INTO resume_document_reviews(document_id,document_revision,review_version,ui_language,degraded,result) VALUES($1,1,'rv','vi',false,'{}')", [id]);

    assert.equal((await s.app.call("DELETE", `/studio/documents/${direct.id}`, { as: a })).status, 200);
    const row = (await s.pool.query("SELECT * FROM resume_documents WHERE id=$1", [direct.id])).rows[0];
    assert.equal(row.content, null); assert.equal(row.title, ""); assert.ok(row.deleted_at);
    assert.equal((await s.app.call("GET", `/studio/documents/${direct.id}`, { as: a })).status, 404);

    // the real DELETE /api/resumes/:id route of server.js, not a copy of its transaction
    const del = await s.full.call("DELETE", `/${resumeId}`, { as: a });
    assert.equal(del.status, 200);
    assert.ok((await s.pool.query("SELECT deleted_at FROM resumes WHERE id=$1", [resumeId])).rows[0].deleted_at);
    const gone = (await s.pool.query("SELECT * FROM resume_documents WHERE id=$1", [linked.id])).rows[0];
    assert.equal(gone.content, null); assert.equal(gone.title, "");
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews WHERE document_id=$1", [linked.id])).rows[0].n, 0);
    const kept = (await s.app.call("GET", `/studio/documents/${free.id}`, { as: a })).body.data;
    assert.equal(kept.title, "Free CV");
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews WHERE document_id=$1", [free.id])).rows[0].n, 1);

    // DELETE /documents clears everything of this user and their reviews
    const all = await s.app.call("DELETE", "/studio/documents", { as: a });
    assert.equal(all.body.data.deleted, 1);
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews")).rows[0].n, 0);
  } finally { await s.close(); }
});

test("creating a document while its source CV is deleted never leaves a live linked document", sql, async () => {
  const s = await setup();
  try {
    const a = user();
    await s.grant(a);
    for (let i = 0; i < 12; i += 1) {
      const resumeId = await kit.insertResume(s.pool, a.id);
      const [created] = await Promise.all([
        s.create(a, { source_resume_id: resumeId }),
        s.full.call("DELETE", `/${resumeId}`, { as: a }),
      ]);
      assert.ok([201, 404].includes(created.status), `unexpected ${created.status}`);
      const live = await s.pool.query("SELECT 1 FROM resume_documents WHERE source_resume_id=$1 AND deleted_at IS NULL", [resumeId]);
      assert.equal(live.rowCount, 0);
    }
  } finally { await s.close(); }
});

