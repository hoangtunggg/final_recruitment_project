// CV Studio consent: purposes, versions, revoke cascade and the races with writers.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { studioRouter } = require("../src/studio/studio-router");
const { lockActiveConsent } = require("../src/studio/consent-store");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.INTERVIEW_HANDOFF_NOTICE_VERSION = "";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { validResume, EXTRACTION, user } = kit;
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("consent routes reject unknown/unavailable purposes and outdated versions without touching the database", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    const u = user();
    const unknown = await app.call("GET", "/studio/consents/marketing", { as: u });
    assert.equal(unknown.status, 404);
    const unavailable = await app.call("GET", "/studio/consents/interview_handoff", { as: u });
    assert.equal(unavailable.status, 404);
    assert.equal(unavailable.body.code, "consent_purpose_unavailable");
    assert.equal((await app.call("PUT", "/studio/consents/interview_handoff", { as: u, body: { notice_version: "v1" } })).body.code, "consent_purpose_unavailable");
    const outdated = await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v0" } });
    assert.equal(outdated.status, 409);
    assert.equal(outdated.body.code, "notice_version_outdated");
    assert.equal((await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: {} })).status, 400);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => {
      assert.equal((await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v1" } })).body.code, "cv_studio_disabled");
    });
  } finally { await app.close(); }
});

async function setup() {
  const db = await kit.createSchema();
  const app = await kit.startApp(studioRouter(db.pool));
  return { ...db, app, close: async () => { await app.close(); await db.drop(); } };
}
const put = (s, u, purpose = "cv_studio") => s.app.call("PUT", `/studio/consents/${purpose}`, { as: u, body: { notice_version: purpose === "cv_studio" ? "v1" : "h1" } });
const get = (s, u, purpose = "cv_studio") => s.app.call("GET", `/studio/consents/${purpose}`, { as: u });

test("PUT is idempotent and keeps granted_at; re-grant after revoke sets a new one; DELETE is idempotent", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    assert.equal((await get(s, u)).body.data.granted, false);
    const first = (await put(s, u)).body.data;
    assert.equal(first.granted, true);
    await sleep(15);
    const second = (await put(s, u)).body.data;
    assert.equal(second.granted_at, first.granted_at);
    assert.equal((await Promise.all([put(s, u), put(s, u)])).every((r) => r.status === 200), true);
    assert.equal((await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u })).status, 200);
    assert.equal((await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u })).status, 200);
    assert.equal((await get(s, u)).body.data.granted, false);
    await sleep(15);
    const again = (await put(s, u)).body.data;
    assert.ok(new Date(again.granted_at) > new Date(first.granted_at));
    assert.equal((await get(s, u)).body.data.granted, true);
    // admin and users never see each other's consent
    assert.equal((await get(s, user("admin"))).body.data.granted, false);
  } finally { await s.close(); }
});

test("interview_handoff needs cv_studio; revoking cv_studio revokes it in the same step; revoking it alone leaves cv_studio", sql, async () => {
  const s = await setup();
  try {
    await kit.withEnv({ INTERVIEW_HANDOFF_NOTICE_VERSION: "h1" }, async () => {
      const u = user();
      const early = await put(s, u, "interview_handoff");
      assert.equal(early.status, 403);
      assert.equal(early.body.code, "consent_required");
      await put(s, u);
      assert.equal((await put(s, u, "interview_handoff")).body.data.granted, true);
      assert.equal((await s.app.call("DELETE", "/studio/consents/interview_handoff", { as: u })).status, 200);
      assert.equal((await get(s, u)).body.data.granted, true);
      await put(s, u, "interview_handoff");
      await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u });
      assert.equal((await get(s, u, "interview_handoff")).body.data.granted, false);
      assert.equal((await get(s, u)).body.data.granted, false);
    });
  } finally { await s.close(); }
});

test("DELETE works when the flag is off and when the handoff version is empty", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await put(s, u);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => {
      assert.equal((await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u })).status, 200);
      assert.equal((await s.app.call("DELETE", "/studio/consents/interview_handoff", { as: u })).status, 200);
    });
    assert.equal((await get(s, u)).body.data.granted, false);
  } finally { await s.close(); }
});

test("a consent for an older notice version does not count", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await s.pool.query("INSERT INTO cv_studio_consents(user_id,purpose,notice_version) VALUES($1,'cv_studio','v0')", [u.id]);
    assert.equal((await get(s, u)).body.data.granted, false);
    assert.equal((await s.app.call("POST", "/studio/documents", { as: u, body: { title: "t", content: validResume(), extraction_info: EXTRACTION } })).status, 403);
    await put(s, u);
    assert.equal((await get(s, u)).body.data.granted, true);
    await s.app.call("DELETE", "/studio/consents/cv_studio", { as: u });
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM cv_studio_consents WHERE user_id=$1 AND revoked_at IS NULL", [u.id])).rows[0].n, 0);
  } finally { await s.close(); }
});

test("internal consent route: both purposes, flag off makes cv_studio not granted", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await put(s, u);
    const read = () => s.app.call("GET", `/internal/studio/consents/${u.id}`, { internal: true });
    const on = (await read()).body.data;
    assert.equal(on.cv_studio.granted, true);
    assert.equal(on.cv_studio.notice_version, "v1");
    assert.ok(on.cv_studio.granted_at);
    assert.equal(on.interview_handoff.granted, false);
    assert.equal((await s.app.call("GET", `/internal/studio/consents/${u.id}`)).status, 401);
    assert.equal((await s.app.call("GET", "/internal/studio/consents/zzz", { internal: true })).status, 400);
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => assert.equal((await read()).body.data.cv_studio.granted, false));
  } finally { await s.close(); }
});

// A writer holds the consent row FOR SHARE (as every write path does); revoking must wait for it, so no write can follow the revoke.
test("race: revoke waits for an in-flight writer, and the writer's row is visible once revoke returns", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await put(s, u);
    const writer = await s.pool.connect();
    await writer.query("BEGIN");
    assert.ok(await lockActiveConsent(writer, u.id, "cv_studio", "v1"));
    let revoked = false;
    const revoke = s.app.call("DELETE", "/studio/consents/cv_studio", { as: u }).then((r) => { revoked = true; return r; });
    await sleep(250);
    assert.equal(revoked, false, "revoke must block behind the writer's FOR SHARE lock");
    await writer.query("INSERT INTO resume_documents(user_id,title,schema_version,content,extraction_info) VALUES($1,'t','1.0','{}','{}')", [u.id]);
    await writer.query("COMMIT");
    writer.release();
    assert.equal((await revoke).status, 200);
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_documents WHERE user_id=$1", [u.id])).rows[0].n, 1);
    assert.equal((await lockActiveConsentOnce(s.pool, u.id)), null);
  } finally { await s.close(); }
});
const lockActiveConsentOnce = async (pool, userId) => (await pool.query("SELECT 1 FROM cv_studio_consents WHERE user_id=$1 AND revoked_at IS NULL", [userId])).rows[0] || null;

// The revoker holds the row first: writers started during the revoke must be refused and write nothing.
test("race: create, update and save-review started during a revoke are refused and write nothing", sql, async () => {
  const s = await setup();
  try {
    const u = user();
    await put(s, u);
    const doc = (await s.app.call("POST", "/studio/documents", { as: u, body: { title: "orig", content: validResume(), extraction_info: EXTRACTION } })).body.data;
    const before = (await s.pool.query("SELECT count(*)::int n FROM resume_documents")).rows[0].n;
    const revoker = await s.pool.connect();
    await revoker.query("BEGIN");
    await revoker.query("UPDATE cv_studio_consents SET revoked_at=now() WHERE user_id=$1", [u.id]);
    const pending = [
      s.app.call("POST", "/studio/documents", { as: u, body: { title: "new", content: validResume(), extraction_info: EXTRACTION } }),
      s.app.call("PUT", `/studio/documents/${doc.id}`, { as: u, body: { revision: 1, title: "changed", content: validResume() } }),
      s.app.call("PUT", "/internal/studio/reviews", { internal: true, body: { user_id: u.id, document_id: doc.id, document_revision: 1, jd_hash: "", job_id: null, review_version: "rv", ui_language: "vi", degraded: false, result: { a: 1 } } }),
    ];
    await sleep(250);
    await revoker.query("COMMIT");
    revoker.release();
    const results = await Promise.all(pending);
    for (const r of results) { assert.equal(r.status, 403); assert.equal(r.body.code, "consent_required"); }
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_documents")).rows[0].n, before);
    assert.equal((await s.pool.query("SELECT title,revision FROM resume_documents WHERE id=$1", [doc.id])).rows[0].title, "orig");
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews")).rows[0].n, 0);
  } finally { await s.close(); }
});

test("race stress: concurrent writers and revoke never write after the revoke returned", sql, async () => {
  const s = await setup();
  try {
    for (let i = 0; i < 8; i += 1) {
      const u = user();
      await put(s, u);
      const writers = Array.from({ length: 4 }, () => s.app.call("POST", "/studio/documents", { as: u, body: { title: "t", content: validResume(), extraction_info: EXTRACTION } }));
      const revoke = s.app.call("DELETE", "/studio/consents/cv_studio", { as: u });
      const [done] = await Promise.all([revoke.then(async (r) => ({ r, n: (await s.pool.query("SELECT count(*)::int n FROM resume_documents WHERE user_id=$1", [u.id])).rows[0].n })), ...writers]);
      const final = (await s.pool.query("SELECT count(*)::int n FROM resume_documents WHERE user_id=$1", [u.id])).rows[0].n;
      assert.equal(final, done.n, "no document appeared after revoke returned");
    }
  } finally { await s.close(); }
});
