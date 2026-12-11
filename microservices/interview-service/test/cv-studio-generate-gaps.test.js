// Generate: AI failure mapping details and the timeout setting (pinned separately from cv-studio-generate.test.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC } = require("../test-support/cv-studio-harness");

const PATH = "/api/resume/generate";
const BODY = { revision: 2, task: "bullet", target: { section: "experience", item_id: "exp_1", bullet_id: null, field: "bullets" }, user_facts: [{ id: "f1", text: "Cut build time" }], ui_language: "en" };
const READY = { variant: { text: "x" }, sources: [{ ref: "f1" }], suggestion_status: "ready", reason_code: null, message: "ok", metadata: {} };
const NOT_SUPPORTED = { variant: null, sources: [], suggestion_status: "not_supported", reason_code: "insufficient_facts", message: "no", metadata: {} };

async function withHarness(run, env = {}) {
  Object.assign(process.env, { CV_STUDIO_GENERATE_ENABLED: "true", CV_STUDIO_DAILY_LIMIT: "50", ...env });
  const h = await startHarness();
  h.state.content = { schema_version: "1.0", basics: { full_name: "T" }, experience: [{ id: "exp_1", bullets: [] }] };
  h.state.ai[PATH] = () => ({ status: 200, body: READY });
  try { await run(h); } finally {
    process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_GENERATE_ENABLED; delete process.env.CV_STUDIO_GENERATE_TIMEOUT_MS; await h.stop();
  }
}
const generate = (h) => h.post(`/documents/${DOC}/generate`, BODY);
const codeOf = async (response) => (await response.json()).code;

test("generate: busy 503 -> resume_busy, 401/403 -> upstream_misconfigured (502)", async () => {
  await withHarness(async (h) => {
    h.state.ai[PATH] = () => ({ status: 503, body: { error: "resume_busy" } });
    const busy = await generate(h);
    assert.equal(busy.status, 503);
    assert.equal(await codeOf(busy), "resume_busy");
    for (const status of [401, 403]) {
      h.state.ai[PATH] = () => ({ status, body: { error: "forbidden", message: "secret" } });
      const response = await generate(h);
      assert.equal(response.status, 502, String(status));
      assert.equal(await codeOf(response), "upstream_misconfigured");
    }
  });
});

test("generate: a 2xx answer that is not JSON -> 502 ai_bad_response, no refund", async () => {
  await withHarness(async (h) => {
    h.state.ai[PATH] = () => ({ status: 200, body: "<html>not json</html>" });
    const response = await generate(h);
    assert.equal(response.status, 502);
    assert.equal(await codeOf(response), "ai_bad_response");
    assert.equal(h.usage.refunds, 0);
  });
});

test("generate: a non-ready answer must have variant null; any other variant is rejected", async () => {
  await withHarness(async (h) => {
    for (const variant of ["text", 5, [], true]) {
      h.state.ai[PATH] = () => ({ status: 200, body: { ...NOT_SUPPORTED, variant } });
      const response = await generate(h);
      assert.equal(response.status, 502, JSON.stringify(variant));
      assert.equal(await codeOf(response), "ai_bad_response");
    }
    h.state.ai[PATH] = () => ({ status: 200, body: NOT_SUPPORTED });
    assert.equal((await generate(h)).status, 200);
  });
});

test("generate: CV_STUDIO_GENERATE_TIMEOUT_MS decides how long the AI call may take", async () => {
  const slow = (ms) => async () => { await new Promise((resolve) => setTimeout(resolve, ms)); return { status: 200, body: READY }; };
  await withHarness(async (h) => { // longer than the generic 400 ms test timeout, shorter than the setting
    h.state.ai[PATH] = slow(900);
    assert.equal((await generate(h)).status, 200);
  }, { CV_STUDIO_GENERATE_TIMEOUT_MS: "3000" });
  await withHarness(async (h) => { // shorter than the generic timeout
    h.state.ai[PATH] = slow(300);
    assert.equal((await generate(h)).status, 504);
  }, { CV_STUDIO_GENERATE_TIMEOUT_MS: "100" });
});
