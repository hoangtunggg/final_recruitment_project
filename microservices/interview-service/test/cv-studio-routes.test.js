// /api/interviews/cv-studio: flag, consent, quota, parse (rewrite: cv-studio-rewrite.test.js, review: cv-studio-review-*.test.js).
// Fake resume-service + ai-service on 127.0.0.1; "no AI call" means the fake ai-service saw no parse/review/rewrite.
const test = require("node:test");
const assert = require("node:assert");
const { startHarness, fakeUsage, DOC, RESUME } = require("../test-support/cv-studio-harness");

const AI_PATHS = ["/api/resume/parse", "/api/resume/review", "/api/resume/rewrite"];
const aiWork = (h) => h.state.calls.ai.filter((c) => AI_PATHS.includes(c.path));
const REWRITE = { revision: 2, target: { type: "scalar", field: "basics.summary" }, ui_language: "en" };
const PARSED = { contract_version: "1.0", resume: RESUME, warnings: [] };

async function withHarness(run, options) {
  const h = await startHarness(options);
  try { await run(h); } finally { await h.stop(); }
}
const code = async (response) => (await response.json()).code;

test("flag off: every cv-studio route answers 404 cv_studio_disabled and nothing is called", async () => {
  await withHarness(async (h) => {
    for (const response of [
      await h.get("/quota"), await h.upload(), await h.post(`/documents/${DOC}/review`, { revision: 2, ui_language: "en" }),
      await h.post(`/documents/${DOC}/rewrite`, REWRITE),
    ]) {
      assert.equal(response.status, 404);
      assert.equal(await code(response), "cv_studio_disabled");
    }
    assert.equal(h.state.calls.ai.length + h.state.calls.resume.length, 0);
  }, { enabled: false });
});

test("GET /quota reports limit, used and remaining without calling any service", async () => {
  await withHarness(async (h) => {
    const body = await (await h.get("/quota")).json();
    assert.deepEqual(body, { success: true, data: { limit: 3, used: 1, remaining: 2 } });
    assert.equal(h.state.calls.ai.length + h.state.calls.resume.length, 0);
  }, { usage: fakeUsage(1) });
});

test("parse: the browser file reaches ai-service with the internal token and the result is returned", async () => {
  await withHarness(async (h) => {
    h.state.ai["/api/resume/parse"] = () => ({ status: 200, body: PARSED });
    const response = await h.upload();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, data: PARSED });
    const [call] = aiWork(h);
    assert.match(call.contentType, /^multipart\/form-data/);
    assert.match(call.raw, /name="file"/);
    assert.match(call.raw, /%PDF-fake/);
    assert.equal(call.token, "ai-token");
    assert.equal(h.usage.used, 1);
    assert.equal(h.state.calls.resume[0].token, "svc-token");
  });
});

test("parse: no consent, consent check unavailable, quota exhausted -> no AI call", async () => {
  await withHarness(async (h) => {
    h.state.granted = false;
    let response = await h.upload();
    assert.equal(response.status, 403);
    assert.equal(await code(response), "consent_required");
    h.state.granted = true;
    h.state.consentStatus = 500;
    response = await h.upload();
    assert.equal(response.status, 503);
    assert.equal(await code(response), "consent_unavailable");
    assert.equal(aiWork(h).length, 0);
    assert.equal(h.usage.used, 0);
  });
  await withHarness(async (h) => {
    const response = await h.upload();
    assert.equal(response.status, 429);
    assert.equal(await code(response), "cv_studio_quota_exceeded");
    assert.equal(aiWork(h).length, 0);
  }, { usage: fakeUsage(3) });
});

test("parse: consent revoked while the AI call runs -> the result is not returned", async () => {
  await withHarness(async (h) => {
    h.state.onAi = () => { h.state.granted = false; };
    h.state.ai["/api/resume/parse"] = () => ({ status: 200, body: PARSED });
    const response = await h.upload();
    assert.equal(response.status, 403);
    const text = await response.text();
    assert.match(text, /consent_required/);
    assert.doesNotMatch(text, /Test User/);
    assert.equal(h.usage.used, 1); // the attempt was spent
  });
});

test("parse: consent re-check unavailable after the AI call -> 503, result withheld", async () => {
  await withHarness(async (h) => {
    h.state.onAi = () => { h.state.consentStatus = 500; };
    const response = await h.upload();
    assert.equal(response.status, 503);
    assert.equal(await code(response), "consent_unavailable");
  });
});

test("parse: quota is spent per attempt; only 503 resume_busy and 404 (disabled) are refunded", async () => {
  const cases = [
    { name: "resume_busy", answer: { status: 503, body: { error: "resume_busy", message: "busy" } }, status: 503, code: "resume_busy", refunded: true },
    { name: "404 disabled", answer: { status: 404, body: { error: "feature_disabled" } }, status: 404, code: "feature_disabled", refunded: true },
    { name: "connection reset after send", answer: "reset", status: 502, code: undefined, refunded: false },
    { name: "misconfigured", answer: { status: 503, body: { error: "misconfigured" } }, status: 503, code: "misconfigured", refunded: false },
    { name: "422", answer: { status: 422, body: { error: "not_a_resume", message: "x" } }, status: 422, code: "not_a_resume", refunded: false },
    { name: "500", answer: { status: 500, body: { error: "boom" } }, status: 502, code: "ai_error", refunded: false },
    { name: "too large", answer: { status: 200, body: { pad: "x".repeat(524289) } }, status: 502, code: "upstream_response_too_large", refunded: false },
    { name: "timeout", answer: "hang", status: 504, code: undefined, refunded: false },
  ];
  for (const c of cases) {
    await withHarness(async (h) => {
      h.state.ai["/api/resume/parse"] = () => c.answer;
      const response = await h.upload();
      assert.equal(response.status, c.status, c.name);
      if (c.code) assert.equal(await code(response), c.code, c.name);
      assert.equal(h.usage.used, c.refunded ? 0 : 1, c.name);
      assert.equal(h.usage.refunds, c.refunded ? 1 : 0, c.name);
    });
  }
});

test("parse: ai-service refusing the connection -> 502 and the attempt is refunded (request never sent)", async () => {
  await withHarness(async (h) => {
    const probe = require("node:net").createServer();
    await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve)); // nothing listens on this port any more: ECONNREFUSED
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${port}`;
    const response = await h.upload();
    assert.equal(response.status, 502);
    assert.equal(h.usage.used, 0);
    assert.equal(h.usage.refunds, 1);
  });
});

test("parse: AI_SERVICE_URL unset -> 503 and the attempt is refunded like review and rewrite", async () => {
  await withHarness(async (h) => {
    delete process.env.AI_SERVICE_URL;
    const response = await h.upload();
    assert.equal(response.status, 503);
    assert.equal(h.usage.used, 0);
    assert.equal(h.usage.refunds, 1);
    assert.equal(aiWork(h).length, 0);
  });
});
