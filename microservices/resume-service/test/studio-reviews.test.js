// CV Studio internal routes (consent state, document fetch, review save/lookup) and the public latest-review route.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { studioRouter } = require("../src/studio/studio-router");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { validResume, EXTRACTION, user } = kit;
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });

test("internal review PUT validates its body before touching the database", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    const base = { user_id: kit.uuid(), document_id: kit.uuid(), document_revision: 1, jd_hash: "", job_id: null, review_version: "rv", ui_language: "vi", degraded: false, result: {} };
    assert.equal((await app.call("PUT", "/internal/studio/reviews", { body: base })).status, 401);
    for (const patch of [{ user_id: "x" }, { document_id: "x" }, { document_revision: 0 }, { jd_hash: "abc" }, { review_version: "" }, { ui_language: "fr" }, { degraded: "no" }, { result: [] }, { job_id: "x" }]) {
      const res = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: { ...base, ...patch } });
      assert.equal(res.status, 400, JSON.stringify(patch));
      assert.equal(res.body.code, "invalid_request");
    }
    const big = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: { ...base, result: { text: "a".repeat(600 * 1024) } } });
    assert.equal(big.status, 413);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => {
      assert.equal((await app.call("PUT", "/internal/studio/reviews", { internal: true, body: base })).body.code, "cv_studio_disabled");
    });
  } finally { await app.close(); }
});

async function setup() {
  const db = await kit.createSchema();
  const app = await kit.startApp(studioRouter(db.pool));
  const u = user();
  await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v1" } });
  const doc = (await app.call("POST", "/studio/documents", { as: u, body: { title: "CV", content: validResume(), extraction_info: EXTRACTION } })).body.data;
  const review = (patch = {}) => ({ user_id: u.id, document_id: doc.id, document_revision: 1, jd_hash: "", job_id: null, review_version: "rv-1", ui_language: "vi", degraded: false, result: { fit_score: 70 }, ...patch });
  const save = (patch) => app.call("PUT", "/internal/studio/reviews", { internal: true, body: review(patch) });
  const lookup = (patch = {}) => {
    const q = new URLSearchParams({ user_id: u.id, document_id: doc.id, document_revision: "1", jd_hash: "", review_version: "rv-1", ui_language: "vi", ...patch });
    return app.call("GET", `/internal/studio/reviews?${q}`, { internal: true });
  };
  return { ...db, app, u, doc, review, save, lookup, close: async () => { await app.close(); await db.drop(); } };
}

test("internal documents: shape, consent_required, ownership, auth", sql, async () => {
  const s = await setup();
  try {
    const url = (id, uid) => `/internal/studio/documents/${id}?user_id=${uid}`;
    const ok = await s.app.call("GET", url(s.doc.id, s.u.id), { internal: true });
    assert.equal(ok.status, 200);
    assert.deepEqual(Object.keys(ok.body.data).sort(), ["content", "extraction_info", "id", "revision", "source_resume_id", "title"]);
    assert.equal(ok.body.data.revision, 1);
    assert.equal((await s.app.call("GET", url(s.doc.id, s.u.id))).status, 401);
    assert.equal((await s.app.call("GET", url(s.doc.id, kit.uuid()), { internal: true })).status, 404);
    assert.equal((await s.app.call("GET", url(kit.uuid(), s.u.id), { internal: true })).status, 404);
    await s.app.call("DELETE", "/studio/consents/cv_studio", { as: s.u });
    const blocked = await s.app.call("GET", url(s.doc.id, s.u.id), { internal: true });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, "consent_required");
    await s.app.call("DELETE", `/studio/documents/${s.doc.id}`, { as: s.u });
    await s.app.call("PUT", "/studio/consents/cv_studio", { as: s.u, body: { notice_version: "v1" } });
    assert.equal((await s.app.call("GET", url(s.doc.id, s.u.id), { internal: true })).status, 404);
  } finally { await s.close(); }
});

test("review PUT/GET: save, exact-key lookup, not found, id stability", sql, async () => {
  const s = await setup();
  try {
    assert.equal((await s.lookup()).status, 404);
    assert.equal((await s.lookup()).body.code, "review_not_found");
    const saved = await s.save();
    assert.equal(saved.status, 200);
    assert.ok(saved.body.data.review_id);
    const found = await s.lookup();
    assert.deepEqual(found.body.data, { review_id: saved.body.data.review_id, document_revision: 1, degraded: false, result: { fit_score: 70 } });
    assert.equal((await s.lookup({ review_version: "rv-2" })).status, 404);
    assert.equal((await s.lookup({ ui_language: "en" })).status, 404);
    assert.equal((await s.lookup({ user_id: kit.uuid() })).status, 404);
    const again = await s.save({ result: { fit_score: 99 } });
    assert.equal(again.body.data.review_id, saved.body.data.review_id);
    assert.equal((await s.lookup()).body.data.result.fit_score, 70, "same key, same quality: first one is kept");
  } finally { await s.close(); }
});

test("review replace rule: non-degraded replaces degraded, never the reverse", sql, async () => {
  const s = await setup();
  try {
    const first = await s.save({ degraded: true, result: { v: "degraded" } });
    const upgraded = await s.save({ degraded: false, result: { v: "full" } });
    assert.equal(upgraded.body.data.review_id, first.body.data.review_id);
    assert.deepEqual(upgraded.body.data, { review_id: first.body.data.review_id, replaced: true });
    let row = (await s.lookup()).body.data;
    assert.equal(row.degraded, false);
    assert.equal(row.result.v, "full");
    const downgrade = await s.save({ degraded: true, result: { v: "degraded-again" } });
    assert.equal(downgrade.status, 200);
    assert.equal(downgrade.body.data.review_id, first.body.data.review_id);
    // nothing was written: the answer carries the stored row so the caller never shows a worse result under the better id
    assert.deepEqual(downgrade.body.data, { review_id: first.body.data.review_id, replaced: false, degraded: false, result: { v: "full" } });
    const same = await s.save({ degraded: false, result: { v: "full-second" } });
    assert.deepEqual(same.body.data, { review_id: first.body.data.review_id, replaced: false, degraded: false, result: { v: "full" } }); // first complete review wins
    row = (await s.lookup()).body.data;
    assert.equal(row.degraded, false);
    assert.equal(row.result.v, "full");
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews")).rows[0].n, 1);
  } finally { await s.close(); }
});

test("review PUT: consent_required, revision conflict, wrong owner, flag off; nothing is stored on failure", sql, async () => {
  const s = await setup();
  try {
    const stranger = await s.save({ user_id: kit.uuid() });
    assert.equal(stranger.status, 403, "no consent for that user");
    const other = user();
    await s.app.call("PUT", "/studio/consents/cv_studio", { as: other, body: { notice_version: "v1" } });
    const notOwner = await s.save({ user_id: other.id });
    assert.equal(notOwner.status, 404);
    assert.equal((await s.save({ document_id: kit.uuid() })).status, 404);
    await s.app.call("PUT", `/studio/documents/${s.doc.id}`, { as: s.u, body: { revision: 1, title: "CV", content: validResume("Changed") } });
    const stale = await s.save();
    assert.equal(stale.status, 409);
    assert.equal(stale.body.code, "document_revision_conflict");
    assert.equal(stale.body.details.current_revision, 2);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => assert.equal((await s.save({ document_revision: 2 })).body.code, "cv_studio_disabled"));
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews")).rows[0].n, 0);
    // after revoke: refused with 403, but an already stored review can still be read (no AI involved)
    assert.equal((await s.save({ document_revision: 2 })).status, 200);
    await s.app.call("DELETE", "/studio/consents/cv_studio", { as: s.u });
    const refused = await s.save({ document_revision: 2, review_version: "rv-2" });
    assert.equal(refused.status, 403);
    assert.equal(refused.body.code, "consent_required");
    assert.equal((await s.lookup({ document_revision: "2" })).status, 200);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => assert.equal((await s.lookup({ document_revision: "2" })).status, 200));
  } finally { await s.close(); }
});

test("public latest review: stale flag, jd_status, filters, ownership; deleting the document removes reviews", sql, async () => {
  const s = await setup();
  try {
    const latest = (as, q = "") => s.app.call("GET", `/studio/documents/${s.doc.id}/reviews/latest${q}`, { as });
    assert.equal((await latest(s.u)).status, 404);
    await s.save({ result: { fit_score: 1 } });
    const fresh = (await latest(s.u)).body.data;
    assert.equal(fresh.document_stale, false);
    assert.equal(fresh.jd_status, null);
    assert.equal(fresh.document_revision, 1);
    assert.deepEqual(fresh.result, { fit_score: 1 });
    await s.pool.query("INSERT INTO resume_document_reviews(document_id,document_revision,jd_hash,review_version,ui_language,degraded,result) VALUES($1,1,$2,'rv-1','vi',false,'{}')", [s.doc.id, "a".repeat(64)]);
    const withJd = (await latest(s.u, `?jd_hash=${"a".repeat(64)}`)).body.data;
    assert.equal(withJd.jd_status, "unknown", "resume-service can never claim a JD review is current");
    assert.equal((await latest(s.u, "?ui_language=en")).status, 404);
    await s.app.call("PUT", `/studio/documents/${s.doc.id}`, { as: s.u, body: { revision: 1, title: "CV", content: validResume("New") } });
    assert.equal((await latest(s.u)).body.data.document_stale, true);
    assert.equal((await latest(user("admin"))).status, 404);
    assert.equal((await latest(user())).status, 404);
    await s.app.call("DELETE", `/studio/documents/${s.doc.id}`, { as: s.u });
    assert.equal((await latest(s.u)).status, 404);
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews")).rows[0].n, 0);
  } finally { await s.close(); }
});
