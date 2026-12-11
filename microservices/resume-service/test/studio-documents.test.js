// CV Studio documents: validation and routing run always; SQL behaviour runs when TEST_DATABASE_URL is set.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { validateDocumentInput, validateContent, MAX_CONTENT_BYTES } = require("../src/studio/document-validation");
const { studioRouter } = require("../src/studio/studio-router");
const { setup } = require("../test-support/studio-fixture");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { validResume, EXTRACTION, user } = kit;

test("validation: accepts a minimal valid document and rejects bad shapes", () => {
  const ok = validateDocumentInput({ title: "My CV", content: validResume(), extraction_info: EXTRACTION });
  assert.equal(ok.title, "My CV");
  const bad = (patch) => assert.throws(() => validateDocumentInput({ title: "t", content: validResume(), extraction_info: EXTRACTION, ...patch }), (e) => e.status === 400);
  bad({ title: "" });
  bad({ title: "x".repeat(201) });
  bad({ title: 5 });
  bad({ content: [] });
  bad({ content: { ...validResume(), schema_version: "2.0" } });
  bad({ content: { ...validResume(), extra: 1 } });
  bad({ content: { ...validResume(), basics: undefined } });
  bad({ extraction_info: { ...EXTRACTION, source_format: "exe" } });
  bad({ extraction_info: { ...EXTRACTION, ocr_used: "no" } });
  bad({ extraction_info: { ...EXTRACTION, more: 1 } });
  bad({ extraction_info: undefined });
});

test("validation: content over 256 KiB UTF-8 is 413 document_too_large", () => {
  const big = validResume();
  big.basics.summary = "é".repeat(MAX_CONTENT_BYTES / 2); // 2 bytes each, plus the JSON envelope pushes it over
  assert.throws(() => validateContent(big), (e) => e.status === 413 && e.code === "document_too_large");
  const edge = validResume();
  edge.basics.summary = "a".repeat(MAX_CONTENT_BYTES - JSON.stringify(validResume()).length - 12);
  assert.doesNotThrow(() => validateContent(edge));
});

const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });

test("routes: auth, role, uuid and flag are enforced before any database access", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    assert.equal((await app.call("GET", "/studio/documents")).status, 401);
    assert.equal((await app.call("GET", "/studio/documents", { as: user("employer") })).status, 403);
    assert.equal((await app.call("GET", "/internal/studio/consents/" + kit.uuid())).status, 401);
    assert.equal((await app.call("GET", "/studio/documents/not-a-uuid", { as: user() })).status, 404);
    assert.equal((await app.call("PUT", "/studio/documents/not-a-uuid", { as: user(), body: {} })).status, 404);
    const tooBig = validResume();
    tooBig.basics.summary = "a".repeat(300 * 1024);
    const res = await app.call("POST", "/studio/documents", { as: user(), body: { title: "t", content: tooBig, extraction_info: EXTRACTION } });
    assert.equal(res.status, 413);
    assert.equal(res.body.code, "document_too_large");
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => {
      const off = await app.call("POST", "/studio/documents", { as: user(), body: { title: "t", content: validResume(), extraction_info: EXTRACTION } });
      assert.equal(off.status, 404);
      assert.equal(off.body.code, "cv_studio_disabled");
      const offPut = await app.call("PUT", `/studio/documents/${kit.uuid()}`, { as: user(), body: { revision: 1, title: "t", content: validResume() } });
      assert.equal(offPut.body.code, "cv_studio_disabled");
    });
  } finally { await app.close(); }
});

test("owner isolation: another user and an admin get 404 for every document route", sql, async () => {
  const s = await setup();
  try {
    const a = user(), b = user(), admin = user("admin");
    for (const u of [a, b, admin]) await s.grant(u);
    const doc = (await s.create(a)).body.data;
    for (const other of [b, admin]) {
      assert.equal((await s.app.call("GET", `/studio/documents/${doc.id}`, { as: other })).status, 404);
      assert.equal((await s.app.call("PUT", `/studio/documents/${doc.id}`, { as: other, body: { revision: 1, title: "x", content: validResume() } })).status, 404);
      assert.equal((await s.app.call("DELETE", `/studio/documents/${doc.id}`, { as: other })).status, 404);
      assert.equal((await s.app.call("GET", `/studio/documents/${doc.id}/reviews/latest`, { as: other })).status, 404);
      assert.deepEqual((await s.app.call("GET", "/studio/documents", { as: other })).body.data, []);
    }
    const stillThere = await s.app.call("GET", `/studio/documents/${doc.id}`, { as: a });
    assert.equal(stillThere.status, 200);
    assert.equal(stillThere.headers.get("cache-control"), "private, no-store");
    assert.equal(stillThere.body.data.revision, 1);
    const list = (await s.app.call("GET", "/studio/documents", { as: a })).body.data;
    assert.equal(list.length, 1);
    assert.equal("content" in list[0], false);
    // deleting all as B must not touch A
    await s.app.call("DELETE", "/studio/documents", { as: b });
    assert.equal((await s.app.call("GET", `/studio/documents/${doc.id}`, { as: a })).status, 200);
  } finally { await s.close(); }
});

test("create requires consent and a live source CV owned by the caller; limit is 20 per user", sql, async () => {
  const s = await setup();
  try {
    const a = user(), b = user();
    const denied = await s.create(a);
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, "consent_required");
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_documents")).rows[0].n, 0);
    await s.grant(a); await s.grant(b);
    const others = await kit.insertResume(s.pool, b.id);
    assert.equal((await s.create(a, { source_resume_id: others })).status, 404);
    assert.equal((await s.create(a, { source_resume_id: "nope" })).status, 400);
    const own = await kit.insertResume(s.pool, a.id);
    const linked = await s.create(a, { source_resume_id: own });
    assert.equal(linked.status, 201);
    assert.equal(linked.body.data.source_resume_id, own);
    // fill up to 20 concurrently, then the 21st is refused
    const rest = await Promise.all(Array.from({ length: 24 }, () => s.create(a)));
    assert.equal(rest.filter((r) => r.status === 201).length, 19);
    assert.equal(rest.filter((r) => r.status === 409 && r.body.code === "document_limit_reached").length, 5);
  } finally { await s.close(); }
});

test("two PUTs on the same revision: exactly one wins, the other gets 409 with current_revision", sql, async () => {
  const s = await setup();
  try {
    const a = user();
    await s.grant(a);
    const doc = (await s.create(a)).body.data;
    const put = (title) => s.app.call("PUT", `/studio/documents/${doc.id}`, { as: a, body: { revision: 1, title, content: validResume("N") } });
    const results = await Promise.all([put("one"), put("two"), put("three")]);
    assert.equal(results.filter((r) => r.status === 200).length, 1);
    const losers = results.filter((r) => r.status === 409);
    assert.equal(losers.length, 2);
    assert.equal(losers[0].body.code, "document_revision_conflict");
    assert.equal(losers[0].body.details.current_revision, 2);
    const now = (await s.app.call("GET", `/studio/documents/${doc.id}`, { as: a })).body.data;
    assert.equal(now.revision, 2);
    // extraction_info and source_resume_id cannot be changed through PUT
    const sneaky = await s.app.call("PUT", `/studio/documents/${doc.id}`, { as: a, body: { revision: 2, title: "t", content: validResume(), extraction_info: { ...EXTRACTION, source_format: "docx" }, source_resume_id: kit.uuid() } });
    assert.equal(sneaky.status, 200);
    assert.deepEqual(sneaky.body.data.extraction_info, EXTRACTION);
    assert.equal(sneaky.body.data.source_resume_id, null);
  } finally { await s.close(); }
});

test("flag off blocks create and update but allows read and delete", sql, async () => {
  const s = await setup();
  try {
    const a = user();
    await s.grant(a);
    const doc = (await s.create(a)).body.data;
    await kit.withEnv({ CV_STUDIO_ENABLED: "false" }, async () => {
      assert.equal((await s.create(a)).body.code, "cv_studio_disabled");
      assert.equal((await s.app.call("PUT", `/studio/documents/${doc.id}`, { as: a, body: { revision: 1, title: "t", content: validResume() } })).body.code, "cv_studio_disabled");
      assert.equal((await s.app.call("GET", `/studio/documents/${doc.id}`, { as: a })).status, 200);
      assert.equal((await s.app.call("GET", "/studio/documents", { as: a })).status, 200);
      assert.equal((await s.app.call("DELETE", `/studio/documents/${doc.id}`, { as: a })).status, 200);
    });
  } finally { await s.close(); }
});

test("migration 002 can be applied twice on a database that already has 001", sql, async () => {
  const s = await setup();
  try {
    const sqlText = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "migrations", "002_cv_studio.sql"), "utf8");
    await s.pool.query(sqlText);
    await assert.rejects(s.pool.query("INSERT INTO resume_documents(user_id,title,schema_version,content,extraction_info,deleted_at) VALUES($1,'name','1.0',NULL,'{}',now())", [kit.uuid()]), /check/i);
  } finally { await s.close(); }
});
