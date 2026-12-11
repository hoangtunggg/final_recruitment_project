// POST /cv-studio/documents/:id/review with a `scope` (phase 13): flag, validation, cache by scope, shape guard, JD dropped.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC, RESUME, REVIEW_VERSION } = require("../test-support/cv-studio-harness");

const REVIEW_PATH = "/api/resume/review";
const CONTENT = { ...RESUME, experience: [{ id: "exp_1", bullets: [] }], skills: [{ id: "sk_1" }] };
const WHOLE = { fit_score: 71, flags: { degraded: false }, review_version: REVIEW_VERSION, score_basis: "jd", interview_handoff: { skills_strong: [] } };
const SECTION = { fit_score: null, sub_scores: null, score_basis: "not_scored", interview_handoff: null, flags: { degraded: false }, review_version: REVIEW_VERSION };
const BODY = { revision: 2, ui_language: "en" };
const SEC = { section: "experience", item_id: null };
const ITEM = { section: "experience", item_id: "exp_1" };

async function withHarness(run, { flag = "true" } = {}) {
  process.env.CV_STUDIO_SECTION_REVIEW_ENABLED = flag;
  process.env.CV_STUDIO_DAILY_LIMIT = "50";
  const h = await startHarness();
  h.state.content = CONTENT;
  h.state.persist = true;
  h.state.ai[REVIEW_PATH] = (body) => ({ status: 200, body: body.scope ? SECTION : WHOLE });
  try { await run(h); } finally { process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_SECTION_REVIEW_ENABLED; await h.stop(); }
}
const review = (h, extra = {}) => h.post(`/documents/${DOC}/review`, { ...BODY, ...extra });
const aiBody = (h, i = 0) => JSON.parse(h.aiCalls(REVIEW_PATH)[i].raw);

test("section review: flag off -> 404 for a scope, scope 'resume' still works", async () => {
  await withHarness(async (h) => {
    const off = await review(h, { scope: SEC });
    assert.equal(off.status, 404);
    assert.equal((await off.json()).code, "cv_studio_section_review_disabled");
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
    assert.equal((await review(h, { scope: "resume" })).status, 200);
    assert.equal((await review(h)).status, 200);
  }, { flag: "false" });
});

test("section review: invalid scope -> 400, no calls", async () => {
  await withHarness(async (h) => {
    const bad = [
      "section", "Resume", 5, null, [], { section: "nope" }, { section: "experience", extra: 1 }, { item_id: "x" },
      { section: "basics", item_id: "x" }, { section: "experience", item_id: "Bad Id" }, { section: "experience", item_id: 7 },
      { section: "experience", item_id: "a".repeat(65) }, { section: "experience", item_id: [] },
    ];
    for (const scope of bad) {
      const response = await review(h, { scope });
      assert.equal(response.status, 400, JSON.stringify(scope));
      assert.equal((await response.json()).code, "invalid_request");
    }
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.state.calls.resume.length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("section review: unknown item -> 422 item_not_found, no quota, no AI", async () => {
  await withHarness(async (h) => {
    const response = await review(h, { scope: { section: "experience", item_id: "nope" } });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).code, "item_not_found");
    assert.equal((await review(h, { scope: { section: "education", item_id: "x" } })).status, 422);
    assert.equal(h.aiCalls(REVIEW_PATH).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("section review: AI body has scope and never a JD, even with job_id / jd_structured sent", async () => {
  await withHarness(async (h) => {
    process.env.CV_STUDIO_JD_ENABLED = "false";
    const response = await review(h, { scope: ITEM, job_id: "44444444-4444-4444-8444-444444444444", jd_structured: { title: "x" } });
    assert.equal(response.status, 200);
    assert.deepEqual(aiBody(h), { resume: CONTENT, extraction_info: { source: "parsed" }, ui_language: "en", scope: ITEM });
    assert.equal(h.state.calls.jobs.length, 0);
    const data = (await response.json()).data;
    assert.deepEqual({ ...data, review_id: "x" }, { review_id: "x", document_revision: 2, review: SECTION, jd_hash: "", job_id: null, scope_key: "item:experience:exp_1" });
    assert.deepEqual(h.state.calls.puts[0], {
      user_id: h.state.calls.puts[0].user_id, document_id: DOC, document_revision: 2, jd_hash: "", job_id: null, scope_key: "item:experience:exp_1",
      review_version: REVIEW_VERSION, ui_language: "en", degraded: false, result: SECTION,
    });
  });
});

test("whole review: body, PUT and answer identical with scope absent and 'resume'", async () => {
  await withHarness(async (h) => {
    const a = await (await review(h)).json();
    h.state.saved.clear();
    const b = await (await review(h, { scope: "resume" })).json();
    assert.deepEqual(a, b);
    assert.deepEqual(Object.keys(a.data).sort(), ["document_revision", "job_id", "jd_hash", "review", "review_id"].sort());
    assert.deepEqual(aiBody(h, 0), aiBody(h, 1));
    assert.equal("scope" in aiBody(h, 0), false);
    assert.equal("scope_key" in h.state.calls.puts[0], false);
    assert.equal(h.state.calls.puts[0].scope_key, undefined);
  });
});

test("section and whole caches never satisfy each other; a stored section review is free", async () => {
  await withHarness(async (h) => {
    await review(h);
    assert.equal(h.usage.takes, 1);
    const first = await (await review(h, { scope: SEC })).json();
    assert.equal(h.aiCalls(REVIEW_PATH).length, 2);
    assert.equal(h.usage.takes, 2);
    const again = await (await review(h, { scope: SEC })).json();
    assert.equal(h.aiCalls(REVIEW_PATH).length, 2);
    assert.equal(h.usage.takes, 2);
    assert.deepEqual(again.data, first.data);
    await review(h, { scope: ITEM });
    assert.equal(h.aiCalls(REVIEW_PATH).length, 3);
    await review(h); // whole is still cached
    assert.equal(h.aiCalls(REVIEW_PATH).length, 3);
    const lookup = h.state.calls.resume.find((c) => c.path.endsWith("/studio/reviews") && c.query.includes("scope_key=section%3Aexperience"));
    assert.ok(lookup);
  });
});

test("section review: a lookup hit whose scope_key differs is a miss (old resume-service)", async () => {
  await withHarness(async (h) => {
    h.state.persist = false;
    h.state.cached = { review_id: "33333333-3333-4333-8333-333333333333", document_revision: 2, degraded: false, result: WHOLE };
    const response = await review(h, { scope: SEC });
    assert.equal(h.aiCalls(REVIEW_PATH).length, 1);
    assert.deepEqual((await response.json()).data.review, SECTION);
  });
});

test("section review: shape guard both ways -> 502 ai_bad_response, nothing saved, no refund", async () => {
  await withHarness(async (h) => {
    const cases = [
      [{ scope: SEC }, { ...SECTION, fit_score: 50 }], [{ scope: SEC }, { ...SECTION, score_basis: "jd" }],
      [{ scope: SEC }, { ...SECTION, interview_handoff: { skills_strong: [] } }], [{ scope: SEC }, WHOLE], [{}, SECTION],
    ];
    for (const [extra, body] of cases) {
      h.state.ai[REVIEW_PATH] = () => ({ status: 200, body });
      const response = await review(h, extra);
      assert.equal(response.status, 502);
      assert.equal((await response.json()).code, "ai_bad_response");
    }
    assert.equal(h.state.calls.puts.length, 0);
    assert.equal(h.usage.refunds, 0);
  });
});

test("section review: AI 422 refunded, review_version mismatch -> 503", async () => {
  await withHarness(async (h) => {
    h.state.ai[REVIEW_PATH] = () => ({ status: 422, body: { error: "invalid_request" } });
    assert.equal((await review(h, { scope: SEC })).status, 422);
    assert.equal(h.usage.refunds, 1);
    h.state.ai[REVIEW_PATH] = () => ({ status: 200, body: { ...SECTION, review_version: "other" } });
    const response = await review(h, { scope: SEC });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "contract_version_mismatch");
  });
});
