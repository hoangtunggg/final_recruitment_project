// Review scopes must never mix, even against a resume-service without migration 003 (it ignores scope_key), and the
// section flag is checked before the scope is validated.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, RESUME, REVIEW_VERSION } = require("../test-support/cv-studio-harness");

const PATH = "/api/resume/review";
const ID = "33333333-3333-4333-8333-333333333333";
const WHOLE = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, score_basis: "jd", interview_handoff: { skills_strong: [] } };
const SECTION = { fit_score: null, sub_scores: null, score_basis: "not_scored", interview_handoff: null, flags: { degraded: false }, review_version: REVIEW_VERSION };
const SEC = { section: "skills", item_id: null };

async function withHarness(run, flag = "true") {
  process.env.CV_STUDIO_SECTION_REVIEW_ENABLED = flag;
  process.env.CV_STUDIO_DAILY_LIMIT = "50";
  const h = await startHarness();
  h.state.content = { ...RESUME, skills: [{ id: "sk_1" }] };
  h.state.ai[PATH] = (body) => ({ status: 200, body: body.scope ? SECTION : WHOLE });
  try { await run(h); } finally { process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_SECTION_REVIEW_ENABLED; await h.stop(); }
}
const review = (h, extra = {}) => h.post(`/documents/${DOC}/review`, { revision: 2, ui_language: "en", ...extra });
const oldPut = (result) => ({ status: 200, body: { success: true, data: { review_id: ID, replaced: false, result } } });

test("old resume-service keeps a whole row: a section save answered with the whole result shows the fresh section review, no id", async () => {
  await withHarness(async (h) => {
    h.state.putStatus = oldPut(WHOLE);
    const data = (await (await review(h, { scope: SEC })).json()).data;
    assert.deepEqual(data.review, SECTION);
    assert.equal(data.review_id, null);
  });
});

test("old resume-service keeps a section row under the whole key: a whole save answered with it shows the fresh whole review, no id", async () => {
  await withHarness(async (h) => {
    h.state.putStatus = oldPut(SECTION);
    const data = (await (await review(h)).json()).data;
    assert.deepEqual(data.review, WHOLE);
    assert.equal(data.review_id, null);
  });
});

test("a stored result of the right scope is still shown under its id (replaced:false)", async () => {
  await withHarness(async (h) => {
    h.state.putStatus = oldPut({ ...SECTION, flags: { degraded: false }, stored: true });
    const data = (await (await review(h, { scope: SEC })).json()).data;
    assert.equal(data.review.stored, true);
    assert.equal(data.review_id, ID);
  });
});

test("cache hits of the other scope are misses in both directions", async () => {
  await withHarness(async (h) => {
    h.state.cached = { review_id: ID, document_revision: 2, degraded: false, result: SECTION }; // a section result under the whole key
    assert.deepEqual((await (await review(h)).json()).data.review, WHOLE);
    assert.equal(h.aiCalls(PATH).length, 1);
    h.state.cached = { review_id: ID, document_revision: 2, degraded: false, scope_key: "section:skills", result: WHOLE }; // a whole result under a section key
    assert.deepEqual((await (await review(h, { scope: SEC })).json()).data.review, SECTION);
    assert.equal(h.aiCalls(PATH).length, 2);
  });
});

test("a whole-CV cache hit of the whole scope is still free", async () => {
  await withHarness(async (h) => {
    h.state.cached = { review_id: ID, document_revision: 2, degraded: false, result: WHOLE };
    assert.deepEqual((await (await review(h)).json()).data.review, WHOLE);
    assert.equal(h.aiCalls(PATH).length, 0);
  });
});

test("flag off: any scope other than absent / 'resume' is 404 (even an invalid one); on: invalid is 400", async () => {
  await withHarness(async (h) => {
    for (const scope of [{ section: "nope" }, "section", null, 5, SEC]) {
      const response = await review(h, { scope });
      assert.equal(response.status, 404, JSON.stringify(scope));
      assert.equal((await response.json()).code, "cv_studio_section_review_disabled");
    }
    assert.equal(h.state.calls.resume.length, 0);
    assert.equal((await review(h, { scope: "resume" })).status, 200);
  }, "false");
  await withHarness(async (h) => { assert.equal((await review(h, { scope: { section: "nope" } })).status, 400); });
});
