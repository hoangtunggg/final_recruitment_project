// Generate gen.v3 contract (phase 13): pass-through of tokens, reason codes, summary input rule.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, DOC } = require("../test-support/cv-studio-harness");
const { READY, TOKENS, REASON_CODES, refused } = require("../test-support/generate-fixtures");

const PATH = "/api/resume/generate";
const BULLET = { section: "experience", item_id: "exp_1", bullet_id: null, field: "bullets" };
const SUMMARY = { section: "basics", item_id: null, bullet_id: null, field: "summary" };
const FACT = { id: "f1", text: "Reduced build time" };
const BODY = { revision: 2, task: "bullet", target: BULLET, user_facts: [FACT], ui_language: "en" };

async function withHarness(run) {
  process.env.CV_STUDIO_GENERATE_ENABLED = "true";
  process.env.CV_STUDIO_DAILY_LIMIT = "50";
  const h = await startHarness();
  h.state.content = { schema_version: "1.0", basics: { full_name: "Test User" }, experience: [{ id: "exp_1", bullets: [] }] };
  try { await run(h); } finally { process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_GENERATE_ENABLED; await h.stop(); }
}
const joined = (texts) => ({ tokens: texts.map((text) => ({ text, origin: "source" })), variant: { ...READY.variant, value: { id: "b", text: texts.join("") } } });
const generate = (h, extra = {}) => h.post(`/documents/${DOC}/generate`, { ...BODY, ...extra });

test("generate: every gen.v3 reason code, source kind and token origin passes through; refusals carry tokens []", async () => {
  await withHarness(async (h) => {
    const order = [["not_supported", "target_not_found"], ["not_supported", "item_full"], ["not_supported", "insufficient_facts"], ["not_supported", "contains_pii"],
      ["not_supported", "injection"], ["not_supported", "language_mismatch"], ["unavailable", "llm_error"], ["unavailable", "budget"], ["over_limit", "over_limit"],
      ["rejected", "no_candidate"], ["rejected", "invalid_plan"], ["rejected", "too_many_sources"], ["rejected", "invalid_suggestion"], ["rejected", "apply_failed"]];
    assert.deepEqual(order.map((o) => o[1]).sort(), [...REASON_CODES].sort());
    for (const [status, code] of order) {
      h.state.ai[PATH] = () => ({ status: 200, body: refused(status, code) });
      const data = (await (await generate(h)).json()).data;
      assert.equal(data.reason_code, code);
      assert.deepEqual(data.tokens, []);
    }
    const kinds = ["user_fact", "title", "skills", "dates"].map((kind, i) => ({ ...READY.sources[0], ref: `f${i + 1}`, kind }));
    const tokens = ["source", "allowlist", "placeholder", "computed"].map((origin) => ({ ...TOKENS[1], origin, text: "a" }));
    const body = { ...READY, sources: kinds, tokens, variant: { ...READY.variant, value: { id: "b", text: "aaaa" } } };
    h.state.ai[PATH] = () => ({ status: 200, body });
    const data = (await (await generate(h)).json()).data;
    assert.deepEqual(data.tokens, tokens);
    assert.equal(data.sources.length, 4);
  });
});

test("generate: summary joins tokens against variant.value (a string)", async () => {
  await withHarness(async (h) => {
    const body = { ...READY, variant: { grounding: "generated", value: "Xin chào" }, tokens: [{ text: "Xin ", origin: "source" }, { text: "chào", origin: "allowlist" }] };
    h.state.ai[PATH] = () => ({ status: 200, body });
    const ok = await generate(h, { task: "summary", target: SUMMARY, user_facts: [] });
    assert.equal(ok.status, 200);
    h.state.ai[PATH] = () => ({ status: 200, body: { ...body, tokens: [{ text: "Xin", origin: "source" }] } });
    assert.equal((await generate(h, { task: "summary", target: SUMMARY, user_facts: [] })).status, 502);
  });
});

test("generate: summary with facts is 400 before the quota", async () => {
  await withHarness(async (h) => {
    const response = await generate(h, { task: "summary", target: SUMMARY, user_facts: [FACT] });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, "invalid_request");
    assert.equal(h.aiCalls(PATH).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("generate: a bad gen.v3 shape (tokens, sources, reason codes, version) -> 502 ai_bad_response", async () => {
  const NOT_SUPPORTED = refused("not_supported", "insufficient_facts");
  await withHarness(async (h) => {
    const bad = [
      { ...READY, tokens: undefined }, { ...READY, tokens: [] }, { ...READY, tokens: "x" }, { ...READY, ...joined(Array(81).fill("a")) },
      { ...READY, tokens: [{ ...TOKENS[0], origin: "llm" }, ...TOKENS.slice(1)] }, { ...READY, tokens: [{ ...TOKENS[0], text: 5 }, ...TOKENS.slice(1)] },
      { ...READY, ...joined(["a".repeat(801)]) }, { ...READY, tokens: [...TOKENS.slice(1)] }, { ...READY, tokens: [null, ...TOKENS] },
      { ...READY, sources: [{ ...READY.sources[0], kind: "bullet" }] }, { ...READY, sources: [{ ...READY.sources[0], kind: "education" }] },
      { ...READY, sources: [{ ...READY.sources[0], quote: "q".repeat(501) }] }, { ...READY, sources: [{ ...READY.sources[0], ref: "x1" }] },
      { ...READY, metadata: { generation_version: "g".repeat(129) } },
      { ...NOT_SUPPORTED, tokens: TOKENS }, { ...NOT_SUPPORTED, reason_code: "unsafe_value" }, { ...READY, reason_code: "invalid_plan" },
      { ...refused("rejected", "no_candidate"), tokens: undefined, variant: undefined },
      { ...NOT_SUPPORTED, reason_code: "llm_error" }, { ...refused("unavailable", "invalid_plan") }, { ...refused("rejected", "over_limit") }, { ...refused("over_limit", "budget") },
      { ...READY, planner: undefined }, { ...READY, planner: "ai" }, { ...READY, planner: 1 }, { ...NOT_SUPPORTED, planner: undefined },
    ];
    for (const body of bad) {
      h.state.ai[PATH] = () => ({ status: 200, body });
      const response = await generate(h);
      assert.equal(response.status, 502, JSON.stringify(body));
      assert.equal((await response.json()).code, "ai_bad_response");
    }
  });
});

test("generate: planner llm|rules is passed through, on ready and on refusals", async () => {
  await withHarness(async (h) => {
    for (const planner of ["llm", "rules"]) {
      for (const body of [{ ...READY, planner }, { ...refused("unavailable", "llm_error"), planner }]) {
        h.state.ai[PATH] = () => ({ status: 200, body });
        const data = (await (await generate(h)).json()).data;
        assert.equal(data.planner, planner);
      }
    }
  });
});
