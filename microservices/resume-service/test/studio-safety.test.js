// Text Postgres refuses (NUL, lone surrogates) is a 400 invalid_document before SQL, and no CV text ever reaches the logs.
const test = require("node:test");
const assert = require("node:assert/strict");
const kit = require("../test-support/studio-kit");
const { validateDocumentInput, validateUpdateInput } = require("../src/studio/document-validation");
const { studioRouter } = require("../src/studio/studio-router");

process.env.CV_STUDIO_NOTICE_VERSION = "v1";
process.env.CV_STUDIO_ENABLED = "true";
const { validResume, EXTRACTION, user } = kit;
const explode = new Proxy({}, { get() { throw new Error("database must not be touched"); } });
const SECRET = "SECRET_CV_SUMMARY_9f3a";
const BAD_TEXT = ["a\u0000b", "x\ud800y", "x\udc00y"];

const withSummary = (summary) => { const doc = validResume(); doc.basics.summary = summary; return doc; };
const isInvalidDocument = (e) => e.status === 400 && e.code === "invalid_document";

test("validation: NUL and lone surrogates in title, content values and content keys are invalid_document", () => {
  for (const bad of BAD_TEXT) {
    assert.throws(() => validateDocumentInput({ title: bad, content: validResume(), extraction_info: EXTRACTION }), isInvalidDocument);
    assert.throws(() => validateDocumentInput({ title: "t", content: withSummary(`${SECRET}${bad}`), extraction_info: EXTRACTION }), isInvalidDocument);
    const nested = validResume();
    nested.experience.push({ company: "c", bullets: ["ok", [bad]] });
    assert.throws(() => validateUpdateInput({ revision: 1, title: "t", content: nested }), isInvalidDocument);
    const keyed = validResume();
    keyed.custom_sections.push({ [bad]: "v" });
    assert.throws(() => validateUpdateInput({ revision: 1, title: "t", content: keyed }), isInvalidDocument);
  }
  // valid astral characters (surrogate pairs), emoji and Vietnamese text stay accepted
  assert.doesNotThrow(() => validateDocumentInput({ title: "CV \u{1F600} Nguyễn", content: withSummary("\u{1F680} ok"), extraction_info: EXTRACTION }));
});

test("routes: NUL in a document or in a review result is 400 invalid_document with the database untouched", async () => {
  const app = await kit.startApp(studioRouter(explode));
  try {
    const create = await app.call("POST", "/studio/documents", { as: user(), body: { title: "t", content: withSummary(`${SECRET}\u0000`), extraction_info: EXTRACTION } });
    assert.equal(create.status, 400);
    assert.equal(create.body.code, "invalid_document");
    assert.equal(JSON.stringify(create.body).includes(SECRET), false);
    const update = await app.call("PUT", `/studio/documents/${kit.uuid()}`, { as: user(), body: { revision: 1, title: "t\u0000", content: validResume() } });
    assert.equal(update.body.code, "invalid_document");
    const review = { user_id: kit.uuid(), document_id: kit.uuid(), document_revision: 1, jd_hash: "", job_id: null, review_version: "rv", ui_language: "vi", degraded: false };
    for (const result of [{ summary: `${SECRET}\u0000` }, { items: [{ tip: "x\ud800" }] }]) {
      const res = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: { ...review, result } });
      assert.equal(res.status, 400);
      assert.equal(res.body.code, "invalid_document");
    }
    const version = await app.call("PUT", "/internal/studio/reviews", { internal: true, body: { ...review, review_version: "rv\u0000", result: {} } });
    assert.equal(version.body.code, "invalid_document");
  } finally { await app.close(); }
});

// A pg DatabaseError carries user data in `where`, `detail` and `internalQuery`.
function pgError(code) {
  return Object.assign(new Error("invalid input syntax"), {
    name: "error", severity: "ERROR", code, constraint: "some_check",
    where: `JSON data, line 1: {"summary":"${SECRET} ...`, detail: `Failing row contains (${SECRET})`, internalQuery: SECRET,
  });
}
const failingPool = (error) => {
  const client = { query: async () => { throw error; }, release() {} };
  return { query: async () => { throw error; }, connect: async () => client };
};

test("logs: a database failure never writes CV text to the logs or to the response; only code and constraint are logged", async () => {
  for (const code of ["22P05", "23514", "40P01", "08006"]) {
    const logger = kit.captureLogger();
    const app = await kit.startApp(studioRouter(failingPool(pgError(code))), { logger });
    try {
      const calls = [
        app.call("POST", "/studio/documents", { as: user(), body: { title: SECRET, content: withSummary(SECRET), extraction_info: EXTRACTION } }),
        app.call("GET", `/studio/documents/${kit.uuid()}`, { as: user() }),
        app.call("PUT", "/internal/studio/reviews", { internal: true, body: { user_id: kit.uuid(), document_id: kit.uuid(), document_revision: 1, jd_hash: "", job_id: null, review_version: "rv", ui_language: "vi", degraded: false, result: { summary: SECRET } } }),
      ];
      for (const res of await Promise.all(calls)) {
        assert.ok([500, 503].includes(res.status), `status ${res.status}`);
        assert.equal(JSON.stringify(res.body).includes(SECRET), false);
      }
      const logged = logger.lines.join("\n");
      assert.ok(logger.lines.length >= 3, "each failure is logged");
      assert.equal(logged.includes(SECRET), false, `log leaked CV text for ${code}`);
      assert.ok(logged.includes(code) && logged.includes("some_check"));
    } finally { await app.close(); }
  }
});

test("logs: validation failures (400, 413) log no CV text", async () => {
  const logger = kit.captureLogger();
  const app = await kit.startApp(studioRouter(explode), { logger });
  try {
    await app.call("POST", "/studio/documents", { as: user(), body: { title: "t", content: withSummary(`${SECRET}\u0000`), extraction_info: EXTRACTION } });
    await app.call("POST", "/studio/documents", { as: user(), body: { title: "t", content: withSummary(SECRET.repeat(30000)), extraction_info: EXTRACTION } });
    assert.equal(logger.lines.join("\n").includes(SECRET), false);
  } finally { await app.close(); }
});
