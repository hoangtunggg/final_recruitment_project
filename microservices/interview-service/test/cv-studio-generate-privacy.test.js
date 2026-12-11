// Generate privacy (phase 13): the user's facts and the result reach ai-service only; never a log, a resume-service call or an error body.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC } = require("../test-support/cv-studio-harness");

const PATH = "/api/resume/generate";
const MARK = "ZXQ-SECRET-MARKER-91";
const CONTENT = { schema_version: "1.0", basics: { full_name: "Test User" }, experience: [{ id: "exp_1", bullets: [] }] };
const BULLET = { section: "experience", item_id: "exp_1", bullet_id: null, field: "bullets" };
const BODY = { revision: 2, task: "bullet", target: BULLET, user_facts: [{ id: "f1", text: `Led ${MARK}` }], ui_language: "en" };
const { READY: BASE, refused } = require("../test-support/generate-fixtures");
const TEXT = `Did ${MARK}`;
const READY = { ...BASE, variant: { grounding: "generated", value: { id: "b1", text: TEXT } }, sources: [{ ...BASE.sources[0], quote: MARK }],
  tokens: [{ text: "Did ", origin: "allowlist" }, { text: MARK, origin: "source" }] };
const REJECTED = refused("rejected", "invalid_plan");

const scenarios = [
  ["ready", (h) => { h.state.ai[PATH] = () => ({ status: 200, body: READY }); }, {}, 200],
  ["rejected", (h) => { h.state.ai[PATH] = () => ({ status: 200, body: REJECTED }); }, {}, 200],
  ["ai 500", (h) => { h.state.ai[PATH] = () => ({ status: 500, body: { error: "x", message: MARK } }); }, {}, 502],
  ["ai 422 with the marker in its message", (h) => { h.state.ai[PATH] = () => ({ status: 422, body: { error: "invalid_request", message: MARK, details: { fact: MARK } } }); }, {}, 422],
  ["timeout", (h) => { h.state.ai[PATH] = () => "hang"; }, {}, 504],
  ["invalid body", () => {}, { task: "nope" }, 400],
  ["too large", () => {}, { pad: "x".repeat(17000) }, 413],
  ["revoked", (h) => { h.state.onAi = async () => { h.state.granted = false; }; }, {}, 403],
];

for (const [name, arrange, extra, status] of scenarios) {
  test(`generate privacy: ${name}`, async () => {
    process.env.CV_STUDIO_GENERATE_ENABLED = "true";
    const h = await startHarness();
    h.state.content = CONTENT;
    h.state.ai[PATH] = () => ({ status: 200, body: READY });
    try {
      arrange(h);
      const response = await h.post(`/documents/${DOC}/generate`, { ...BODY, ...extra });
      assert.equal(response.status, status);
      const text = await response.text();
      if (status !== 200) assert.equal(text.includes(MARK), false, "error body");
      assert.equal(h.state.logs.join("\n").includes(MARK), false, "logs");
      assert.equal(JSON.stringify(h.state.calls.resume).includes(MARK), false, "resume-service calls");
      assert.equal(JSON.stringify(h.state.calls.puts).includes(MARK), false, "stored");
      for (const call of h.aiCalls(PATH)) assert.equal(call.raw.includes(MARK), true);
      if (status === 200 && name === "ready") assert.equal(h.aiCalls(PATH).length, 1);
    } finally { delete process.env.CV_STUDIO_GENERATE_ENABLED; await h.stop(); }
  });
}
