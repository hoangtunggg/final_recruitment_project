// /api/interviews/cv-studio: rewrite: input checks, consent, quota, refund rule.
// Fake resume-service + ai-service on 127.0.0.1; "no AI call" means the fake ai-service saw no parse/review/rewrite.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, fakeUsage, deadUrl, DOC, RESUME } = require("../test-support/cv-studio-harness");

const AI_PATHS = ["/api/resume/parse", "/api/resume/review", "/api/resume/rewrite"];
const aiWork = (h) => h.state.calls.ai.filter((c) => AI_PATHS.includes(c.path));
const REWRITE = { revision: 2, target: { type: "scalar", field: "basics.summary" }, ui_language: "en" };

async function withHarness(run, options) {
  const h = await startHarness(options);
  try { await run(h); } finally { await h.stop(); }
}
const code = async (response) => (await response.json()).code;

test("rewrite: builds the upstream body from the stored document and returns the result", async () => {
  await withHarness(async (h) => {
    h.state.ai["/api/resume/rewrite"] = () => ({ status: 200, body: { variant: null, suggestion_status: "unavailable" } });
    const response = await h.post(`/documents/${DOC}/rewrite`, { ...REWRITE, resume: { evil: true } });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { variant: null, suggestion_status: "unavailable" });
    const [call] = aiWork(h);
    assert.deepEqual(JSON.parse(call.raw), { resume: RESUME, target: REWRITE.target, jd_structured: null, ui_language: "en" });
    assert.equal(h.usage.used, 1);
    assert.equal(h.usage.refunds, 0);
  });
});

test("rewrite: bad input, unknown document, stale revision, no consent -> no AI call", async () => {
  await withHarness(async (h) => {
    let response = await h.post(`/documents/${DOC}/rewrite`, { ...REWRITE, target: "nope" });
    assert.equal(response.status, 400);
    response = await h.post(`/documents/${DOC}/rewrite`, { ...REWRITE, ui_language: "xx" });
    assert.equal(response.status, 400);
    response = await h.post("/documents/not-a-uuid/rewrite", REWRITE);
    assert.equal(response.status, 404);
    h.state.docStatus = 404;
    response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 404);
    h.state.docStatus = 200;
    response = await h.post(`/documents/${DOC}/rewrite`, { ...REWRITE, revision: 1 });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.code, "document_revision_conflict");
    assert.equal(body.details.current_revision, 2);
    h.state.granted = false;
    response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 403);
    h.state.granted = true;
    h.state.docStatus = 500;
    response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 503);
    assert.equal(await code(response), "consent_unavailable");
    assert.equal(aiWork(h).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("rewrite: quota exhausted -> 429 without an AI call", async () => {
  await withHarness(async (h) => {
    const response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 429);
    assert.equal(await code(response), "cv_studio_quota_exceeded");
    assert.equal(aiWork(h).length, 0);
  }, { usage: fakeUsage(3) });
});

test("rewrite: consent revoked during the AI call -> result not returned", async () => {
  await withHarness(async (h) => {
    h.state.onAi = () => { h.state.granted = false; };
    const response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 403);
    assert.equal(await code(response), "consent_required");
  });
});

test("rewrite: only 503 resume_busy and 404 are refunded", async () => {
  for (const [answer, refunded] of [
    [{ status: 503, body: { error: "resume_busy" } }, true],
    [{ status: 404, body: { error: "feature_disabled" } }, true],
    ["reset", false],
    [{ status: 503, body: { error: "misconfigured" } }, false],
    [{ status: 500, body: { error: "x" } }, false],
    ["hang", false],
  ]) {
    await withHarness(async (h) => {
      h.state.ai["/api/resume/rewrite"] = () => answer;
      await h.post(`/documents/${DOC}/rewrite`, REWRITE);
      assert.equal(h.usage.used, refunded ? 0 : 1);
    });
  }
});

test("rewrite: ai-service refusing the connection -> 502 ai_unreachable and the attempt is refunded", async () => {
  await withHarness(async (h) => {
    process.env.AI_SERVICE_URL = await deadUrl();
    const response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 502);
    assert.equal(await code(response), "ai_unreachable");
    assert.equal(h.usage.used, 0);
    assert.equal(h.usage.refunds, 1);
  });
});

test("rewrite: only a non-ready answer that made no LLM call (input_tokens 0) is refunded, exactly once", async () => {
  for (const [body, refunds] of [
    [{ variant: { text: "x" }, suggestion_status: "ready", metadata: { input_tokens: 320 } }, 0],
    [{ variant: { text: "x" }, suggestion_status: "ready", metadata: { input_tokens: 0 } }, 0],
    // an LLM call was made (tokens > 0) and its answer was rejected: the turn is spent
    [{ variant: null, suggestion_status: "rejected", reason_code: "placeholder_position", metadata: { input_tokens: 320 } }, 0],
    // no LLM call (input_tokens 0): the turn is given back
    [{ variant: null, suggestion_status: "unavailable", metadata: { input_tokens: 0 } }, 1],
    [{ variant: null, suggestion_status: "rejected", metadata: { input_tokens: 0 } }, 1],
    // token count unknown: keep the quota
    [{ variant: null, suggestion_status: "unavailable" }, 0],
    [{ variant: null }, 0],
  ]) {
    await withHarness(async (h) => {
      h.state.ai["/api/resume/rewrite"] = () => ({ status: 200, body });
      const response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data, body);
      assert.equal(h.usage.refunds, refunds);
      assert.equal(h.usage.used, 1 - refunds);
    });
  }
});

test("rewrite: a failing refund after a non-ready answer is logged and the answer is still sent", async () => {
  const usage = fakeUsage();
  usage.refund = async () => { throw new Error("refund boom"); };
  await withHarness(async (h) => {
    h.state.ai["/api/resume/rewrite"] = () => ({ status: 200, body: { variant: null, suggestion_status: "unavailable", metadata: { input_tokens: 0 } } });
    const response = await h.post(`/documents/${DOC}/rewrite`, REWRITE);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.suggestion_status, "unavailable");
    assert.ok(h.state.logs.some((l) => l.includes("cv studio quota refund failed") && l.includes("refund boom")));
  }, { usage });
});
