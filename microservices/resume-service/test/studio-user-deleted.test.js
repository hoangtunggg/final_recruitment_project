// user.deleted handler: same lock order as every writer (consent -> source CV -> document), retry on deadlock.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { setup } = require("../test-support/studio-fixture");
const { handlers } = require("../src/studio/studio-events");
const { requireConsent } = require("../src/studio/consent-store");
const { withTransaction } = require("@jobportal/service-kit");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const sql = { skip: !kit.HAS_DB && "TEST_DATABASE_URL not set" };
const { user } = kit;
const event = (userId) => ({ id: kit.uuid(), type: "user.deleted", payload: { userId } });

// Records statements; `failures` is a list of error codes to throw on the first matching UPDATE/DELETE statements.
function fakeClient(failures = []) {
  const statements = [];
  return {
    statements,
    async query(text) {
      const sqlText = String(text).replace(/\s+/g, " ").trim();
      statements.push(sqlText);
      if (/^(UPDATE|DELETE)/.test(sqlText) && failures.length) throw Object.assign(new Error("boom"), { code: failures.shift() });
      return { rows: [], rowCount: 0 };
    },
  };
}
const firstIndex = (statements, pattern) => statements.findIndex((text) => pattern.test(text));

test("lock order: consents first, then the user's source CVs, then documents", async () => {
  const client = fakeClient();
  await handlers["user.deleted"](client, event(kit.uuid()));
  const consent = firstIndex(client.statements, /cv_studio_consents/);
  const resumes = firstIndex(client.statements, /FROM resumes .*FOR UPDATE/);
  const documents = firstIndex(client.statements, /resume_documents/);
  assert.ok(consent >= 0 && resumes > consent && documents > resumes, client.statements.join("\n"));
});

test("a deadlock or serialization failure is retried (savepoint rollback), then the handler succeeds", async () => {
  for (const code of ["40P01", "40001"]) {
    const client = fakeClient([code, code]);
    await handlers["user.deleted"](client, event(kit.uuid()));
    assert.equal(client.statements.filter((t) => t.startsWith("ROLLBACK TO SAVEPOINT")).length, 2);
    assert.ok(client.statements.at(-1).startsWith("RELEASE SAVEPOINT"));
  }
});

test("retries are bounded and other errors are not retried", async () => {
  const stuck = fakeClient(Array(20).fill("40P01"));
  await assert.rejects(handlers["user.deleted"](stuck, event(kit.uuid())), (e) => e.code === "40P01");
  assert.ok(stuck.statements.filter((t) => t.startsWith("SAVEPOINT")).length <= 5);
  const other = fakeClient(["23514"]);
  await assert.rejects(handlers["user.deleted"](other, event(kit.uuid())), (e) => e.code === "23514");
  assert.equal(other.statements.filter((t) => t.startsWith("SAVEPOINT")).length, 1);
});

test("a writer holding the consent lock and the handler never deadlock: the handler waits, then deletes", sql, async () => {
  const s = await setup();
  try {
    const a = user();
    await s.grant(a);
    const doc = (await s.create(a)).body.data;
    {
      const writer = await s.pool.connect();
      try {
        await writer.query("BEGIN");
        await requireConsent(writer, a.id); // what every writer does first
        const deleter = withTransaction(s.pool, (c) => handlers["user.deleted"](c, event(a.id)));
        await new Promise((resolve) => setTimeout(resolve, 150)); // the handler is now waiting for the consent row
        await writer.query("UPDATE resume_documents SET revision = revision + 1 WHERE id = $1", [doc.id]);
        await writer.query("COMMIT");
        await deleter; // would be 40P01 when the handler locked documents before consents
      } finally { writer.release(); }
    }
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_documents WHERE user_id=$1", [a.id])).rows[0].n, 0);
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM cv_studio_consents WHERE user_id=$1", [a.id])).rows[0].n, 0);
  } finally { await s.close(); }
});

test("user.deleted handler removes documents, reviews and consents and is safe to repeat", sql, async () => {
  const s = await setup();
  try {
    const a = user(), b = user();
    await s.grant(a); await s.grant(b);
    const doc = (await s.create(a)).body.data;
    const keep = (await s.create(b)).body.data;
    await s.pool.query("INSERT INTO resume_document_reviews(document_id,document_revision,review_version,ui_language,degraded,result) VALUES($1,1,'rv','vi',false,'{}')", [doc.id]);
    const event = { id: kit.uuid(), type: "user.deleted", payload: { userId: a.id } };
    for (let i = 0; i < 2; i += 1) await withTransaction(s.pool, (c) => handlers["user.deleted"](c, event));
    for (const table of ["resume_documents", "cv_studio_consents"]) assert.equal((await s.pool.query(`SELECT count(*)::int n FROM ${table} WHERE user_id=$1`, [a.id])).rows[0].n, 0);
    assert.equal((await s.pool.query("SELECT count(*)::int n FROM resume_document_reviews WHERE document_id=$1", [doc.id])).rows[0].n, 0);
    assert.equal((await s.app.call("GET", `/studio/documents/${keep.id}`, { as: b })).status, 200);
    await assert.doesNotReject(withTransaction(s.pool, (c) => handlers["user.deleted"](c, { id: kit.uuid(), type: "user.deleted", payload: {} })));
  } finally { await s.close(); }
});

