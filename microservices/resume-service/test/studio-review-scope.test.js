// Review cache by scope ("resume" | "section:<s>" | "item:<s>:<id>"): storage, lookups, latest and handoff stay whole-CV only.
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
const JOB = "44444444-4444-4444-8444-444444444444";
const SECTION = "section:experience";
const ITEM = "item:experience:exp-1";
const BAD_SCOPES = ["section:", "Resume", "item:experience:", "item:basics:x", "section:nope", `item:experience:${"a".repeat(65)}`, 5, null, ""];

test("scope_key is validated before the database on PUT, GET and public latest", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    const base = { user_id: kit.uuid(), document_id: kit.uuid(), document_revision: 1, jd_hash: "", job_id: null, review_version: "rv", ui_language: "vi", degraded: false, result: {} };
    const code = async (body) => { const r = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: { ...base, ...body } }); return [r.status, r.body.code]; };
    for (const scope_key of BAD_SCOPES) assert.deepStrictEqual(await code({ scope_key }), [400, "invalid_request"], String(scope_key));
    assert.deepStrictEqual(await code({ scope_key: SECTION, jd_hash: H1 }), [400, "invalid_request"]);
    assert.deepStrictEqual(await code({ scope_key: SECTION, jd_hash: H1, job_id: JOB }), [400, "invalid_request"]);
    const key = (extra) => `/internal/studio/reviews?${new URLSearchParams({ user_id: kit.uuid(), document_id: kit.uuid(), document_revision: "1", review_version: "rv", ui_language: "vi", ...extra })}`;
    for (const scope_key of ["section:", "Resume", "item:basics:x"]) assert.equal((await app.call("GET", key({ scope_key }), { internal: true })).status, 400, scope_key);
    const pub = (extra) => app.call("GET", `/studio/documents/${kit.uuid()}/reviews/latest?${new URLSearchParams(extra)}`, { as: user() });
    for (const extra of [{ scope_key: "section:" }, { scope_key: "bogus" }, { scope_key: SECTION, jd_hash: H1 }]) assert.equal((await pub(extra)).status, 400, JSON.stringify(extra));
  } finally { await app.close(); }
});

test("reviews of one revision are stored per scope; lookups, latest and handoff only ever see the whole CV by default", sql, async () => {
  const db = await kit.createSchema();
  const app = await kit.startApp(studioRouter(db.pool));
  try {
    const u = user();
    await app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v1" } });
    const doc = (await app.call("POST", "/studio/documents", { as: u, body: { title: "CV", content: validResume(), extraction_info: EXTRACTION } })).body.data;
    const body = (patch) => ({ user_id: u.id, document_id: doc.id, document_revision: 1, jd_hash: "", job_id: null, review_version: "rv-1", ui_language: "vi", degraded: false, result: { fit_score: 1 }, ...patch });
    const save = async (patch) => (await app.call("PUT", "/internal/studio/reviews", { internal: true, body: body(patch) })).body.data;
    const lookup = (extra = {}) => app.call("GET", `/internal/studio/reviews?${new URLSearchParams({ user_id: u.id, document_id: doc.id, document_revision: "1", review_version: "rv-1", ui_language: "vi", ...extra })}`, { internal: true });
    const latest = (extra = {}) => app.call("GET", `/studio/documents/${doc.id}/reviews/latest?${new URLSearchParams(extra)}`, { as: u });
    const jdLatest = () => app.call("GET", `/internal/studio/reviews/latest?${new URLSearchParams({ user_id: u.id, document_id: doc.id, jd_hash: "" })}`, { internal: true });
    const handoff = (id) => app.call("GET", `/internal/studio/reviews/${id}/handoff?user_id=${u.id}`, { internal: true });

    // Only section rows exist: the JD-style latest and the default latest see nothing.
    const sec = await save({ scope_key: SECTION, result: { sec: 1 } });
    assert.equal((await jdLatest()).status, 404);
    assert.equal((await latest()).status, 404);
    assert.equal((await lookup()).status, 404);
    assert.equal((await handoff(sec.review_id)).status, 404);

    const whole = await save({ result: { whole: 1, interview_handoff: { ok: true } } });
    const item = await save({ scope_key: ITEM, result: { item: 1 } });
    assert.equal(new Set([whole.review_id, sec.review_id, item.review_id]).size, 3);
    const got = async (extra) => (await lookup(extra)).body.data;
    assert.deepStrictEqual([(await got()).review_id, (await got({ scope_key: "resume" })).review_id], [whole.review_id, whole.review_id]);
    assert.equal((await got({ scope_key: SECTION })).review_id, sec.review_id);
    assert.equal((await got({ scope_key: ITEM })).review_id, item.review_id);
    assert.equal((await got({ scope_key: ITEM })).scope_key, ITEM);
    assert.equal((await lookup({ scope_key: "section:skills" })).status, 404);

    // A section save never touches the whole-CV row; each scope has its own degraded rule.
    assert.deepStrictEqual((await got()).result, { whole: 1, interview_handoff: { ok: true } });
    const degraded = await save({ scope_key: "section:skills", degraded: true, result: { d: 1 } });
    const better = await save({ scope_key: "section:skills", result: { d: 2 } });
    assert.equal(better.review_id, degraded.review_id);
    const kept = await save({ scope_key: "section:skills", degraded: true, result: { d: 3 } });
    assert.deepStrictEqual([kept.replaced, kept.result], [false, { d: 2 }]);
    assert.deepStrictEqual((await got()).result, { whole: 1, interview_handoff: { ok: true } });

    // Newer section row must not win the default latest.
    await db.pool.query("UPDATE resume_document_reviews SET created_at = now() + interval '1 hour' WHERE scope_key <> 'resume'");
    assert.equal((await latest()).body.data.review_id, whole.review_id);
    assert.equal((await latest({ scope_key: SECTION })).body.data.review_id, sec.review_id);
    assert.equal((await latest({ scope_key: SECTION })).body.data.scope_key, SECTION);
    assert.equal((await latest({ scope_key: "section:education" })).status, 404);
    assert.equal((await jdLatest()).body.data.review_id, whole.review_id);
    assert.equal((await handoff(whole.review_id)).status, 200);
    assert.equal((await handoff(item.review_id)).status, 404);

    // Deleting the document removes every scope.
    assert.equal((await app.call("DELETE", `/studio/documents/${doc.id}`, { as: u })).status, 200);
    assert.equal((await db.pool.query("SELECT count(*)::int AS n FROM resume_document_reviews")).rows[0].n, 0);
  } finally { await app.close(); await db.drop(); }
});
