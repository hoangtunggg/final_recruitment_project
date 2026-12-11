// Migration 003 (review scope) and its manual down script, against a real database in an own schema.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");

const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const UP = "003_resume_review_scope.sql";
const DOWN = "rollback/003_resume_review_scope.down.sql";
const OLD_KEY = "resume_document_reviews_document_id_document_revision_jd_ha_key";
const H1 = "a".repeat(64);
const JOB = "44444444-4444-4444-8444-444444444444";

async function setup() {
  const db = await kit.createSchema({ through: "002" });
  await db.pool.query("CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const docs = [];
  for (let i = 0; i < 2; i += 1) {
    const { rows } = await db.pool.query(
      "INSERT INTO resume_documents(user_id, title, schema_version, content, extraction_info) VALUES ($1,'CV','1.0','{}','{}') RETURNING id", [kit.uuid()]);
    docs.push(rows[0].id);
  }
  const ins = (doc, rev, hash, job, lang, degraded) => db.pool.query(
    "INSERT INTO resume_document_reviews(document_id, document_revision, jd_hash, job_id, review_version, ui_language, degraded, result) VALUES ($1,$2,$3,$4,'rv-1',$5,$6,$7)",
    [doc, rev, hash, job, lang, degraded, JSON.stringify({ fit_score: rev, hash })]);
  await ins(docs[0], 1, "", null, "vi", false);
  await ins(docs[0], 1, "", null, "en", false);
  await ins(docs[0], 1, H1, null, "vi", false);
  await ins(docs[0], 2, H1, JOB, "vi", true);
  await ins(docs[1], 1, "", null, "vi", false);
  return { db, docs };
}
const snapshot = async (pool) => (await pool.query(
  "SELECT count(*)::int AS n, md5(string_agg(id::text || result::text || jd_hash || ui_language, ',' ORDER BY id)) AS h FROM resume_document_reviews")).rows[0];
const constraints = async (pool) => (await pool.query(
  "SELECT conname FROM pg_constraint WHERE conrelid = 'resume_document_reviews'::regclass ORDER BY conname")).rows.map((r) => r.conname);
const oldStyleUpsert = (pool, doc) => pool.query(
  `INSERT INTO resume_document_reviews(document_id, document_revision, jd_hash, review_version, ui_language, degraded, result)
   VALUES ($1,1,'','rv-1','vi',false,'{}') ON CONFLICT (document_id, document_revision, jd_hash, review_version, ui_language) DO NOTHING`, [doc]);
const insertScoped = (pool, doc, scope, hash = "", job = null) => pool.query(
  "INSERT INTO resume_document_reviews(document_id, document_revision, scope_key, jd_hash, job_id, review_version, ui_language, degraded, result) VALUES ($1,1,$2,$3,$4,'rv-x','vi',false,'{}')",
  [doc, scope, hash, job]);

test("003 keeps every existing row as a whole-CV review and swaps the unique key; running it twice is safe", sql, async () => {
  const { db, docs } = await setup();
  try {
    const before = await snapshot(db.pool);
    await kit.applySql(db.pool, UP, { runner: true });
    assert.deepStrictEqual(await snapshot(db.pool), before);
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM resume_document_reviews WHERE scope_key <> 'resume'")).rows[0].n, 0);
    const names = await constraints(db.pool);
    assert.ok(names.includes("resume_document_reviews_cache_key"));
    assert.ok(!names.includes(OLD_KEY));
    await assert.rejects(oldStyleUpsert(db.pool, docs[0]), /no unique or exclusion constraint/);
    await kit.applySql(db.pool, UP);
    assert.deepStrictEqual(await snapshot(db.pool), before);
    assert.deepStrictEqual(await constraints(db.pool), names);
  } finally { await db.drop(); }
});

test("003 CHECK constraints reject malformed scope keys and a JD on a section row", sql, async () => {
  const { db, docs } = await setup();
  try {
    await kit.applySql(db.pool, UP, { runner: true });
    await insertScoped(db.pool, docs[0], "section:experience");
    await insertScoped(db.pool, docs[0], "item:experience:exp-1");
    for (const bad of ["section:", "Resume", "item:experience:", `item:experience:${"a".repeat(80)}`, "section:Experience", "other"]) {
      await assert.rejects(insertScoped(db.pool, docs[1], bad), /scope_key_format/, bad);
    }
    await assert.rejects(insertScoped(db.pool, docs[1], "section:skills", H1), /section_has_no_jd/);
    await assert.rejects(insertScoped(db.pool, docs[1], "section:skills", "", JOB), /section_has_no_jd/);
    await insertScoped(db.pool, docs[1], "section:skills");
    await assert.rejects(insertScoped(db.pool, docs[1], "section:skills"), /cache_key/);
    await assert.rejects(insertScoped(db.pool, docs[1], null), /null value in column "scope_key"/); // NULLs would be distinct in the UNIQUE key
  } finally { await db.drop(); }
});

test("003 aborts on duplicate cache keys and leaves the table untouched", sql, async () => {
  const { db, docs } = await setup();
  try {
    await kit.applySql(db.pool, UP, { runner: true });
    await db.pool.query("ALTER TABLE resume_document_reviews DROP CONSTRAINT resume_document_reviews_cache_key");
    await insertScoped(db.pool, docs[1], "section:skills");
    await insertScoped(db.pool, docs[1], "section:skills");
    const before = { snap: await snapshot(db.pool), names: await constraints(db.pool) };
    await db.pool.query("DELETE FROM schema_migrations");
    await assert.rejects(kit.applySql(db.pool, UP, { runner: true }), /duplicate cache keys/);
    assert.deepStrictEqual({ snap: await snapshot(db.pool), names: await constraints(db.pool) }, before);
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM schema_migrations")).rows[0].n, 0);
  } finally { await db.drop(); }
});

test("down script: drops section rows, restores the named old key, forgets 003, is repeatable; 003 re-applies", sql, async () => {
  const { db, docs } = await setup();
  try {
    const whole = await snapshot(db.pool);
    await kit.applySql(db.pool, UP, { runner: true });
    // A section row that would collide with the whole-CV row on the old key.
    await insertScoped(db.pool, docs[0], "section:experience");
    await insertScoped(db.pool, docs[0], "item:experience:exp-1");
    await kit.applySql(db.pool, DOWN);
    assert.deepStrictEqual(await snapshot(db.pool), whole);
    const names = await constraints(db.pool);
    assert.ok(names.includes(OLD_KEY));
    assert.ok(!names.includes("resume_document_reviews_cache_key"));
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM schema_migrations WHERE version = $1", [UP])).rows[0].n, 0);
    await oldStyleUpsert(db.pool, docs[0]);
    await kit.applySql(db.pool, DOWN);
    assert.deepStrictEqual(await constraints(db.pool), names);
    await kit.applySql(db.pool, UP, { runner: true });
    assert.ok((await constraints(db.pool)).includes("resume_document_reviews_cache_key"));
    assert.deepStrictEqual(await snapshot(db.pool), whole);
  } finally { await db.drop(); }
});
