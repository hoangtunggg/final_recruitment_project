// The manual down script must lock the table before it deletes section rows: a section row committed while it runs
// would otherwise survive under the restored old key and be served as a whole-CV review by old code.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const kit = require("../test-support/studio-kit");

const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const DOWN_FILE = path.join(__dirname, "..", "migrations", "rollback", "003_resume_review_scope.down.sql");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("down script: the table lock is the first statement, before the DELETE", () => {
  const statements = fs.readFileSync(DOWN_FILE, "utf8").split("\n").filter((line) => !line.startsWith("--") && line.trim() && !/^(BEGIN|SET LOCAL)/.test(line));
  assert.match(statements[0], /^LOCK TABLE resume_document_reviews IN ACCESS EXCLUSIVE MODE;/);
  assert.match(statements[1], /^DELETE FROM resume_document_reviews/);
});

test("down script: a section row committed while it waits for the lock is deleted too", sql, async () => {
  const db = await kit.createSchema({ through: "003" });
  await db.pool.query("CREATE TABLE schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const writer = await db.pool.connect();
  try {
    const { rows } = await db.pool.query(
      "INSERT INTO resume_documents(user_id, title, schema_version, content, extraction_info) VALUES ($1,'CV','1.0','{}','{}') RETURNING id", [kit.uuid()]);
    await writer.query("BEGIN"); // new code saving a section review: holds ROW EXCLUSIVE, not yet committed
    await writer.query(
      "INSERT INTO resume_document_reviews(document_id, document_revision, scope_key, review_version, ui_language, degraded, result) VALUES ($1,1,'section:skills','rv-x','vi',false,'{}')", [rows[0].id]);
    const down = kit.applySql(db.pool, "rollback/003_resume_review_scope.down.sql");
    await sleep(400); // the script is now waiting behind the writer
    await writer.query("COMMIT");
    await down;
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM resume_document_reviews")).rows[0].n, 0);
  } finally { writer.release(); await db.drop(); }
});
