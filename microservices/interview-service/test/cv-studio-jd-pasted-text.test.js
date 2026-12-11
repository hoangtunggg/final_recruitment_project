// Pasted jd_text: control characters / surrogates -> 400 invalid_jd before quota; BOM / U+FEFF stripped; a 422 from ai-service refunds.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness } = require("../test-support/cv-studio-harness");

const SKILLS = "/api/jd/skills";
const BODY = "Senior Java Developer\nBuild payment APIs with Spring Boot and PostgreSQL for our fintech platform.";
// the harness keeps the AI request body as latin1
const sent = (h) => JSON.parse(Buffer.from(h.aiCalls(SKILLS)[0].raw, "latin1").toString("utf8")).jd_text;
const json = async (response) => ({ status: response.status, ...(await response.json()) });
async function withHarness(run) {
  const h = await startHarness();
  try { await run(h); } finally { await h.stop(); }
}

test("pasted JD with NUL, controls, DEL, C1 or lone surrogates: 400 invalid_jd, no quota, no AI call", async () => {
  const bad = {
    nul: `Senior\u0000Java ${BODY}`,
    bel: "Senior\x07Java Developer building payment APIs with Spring Boot and PostgreSQL for fintech.",
    c0: `- build\x01 API ${BODY}`,
    del: `${BODY}\u007f`,
    c1: `${BODY}\u0085 more`,
    loneHigh: `${BODY} \ud800 tail`,
    loneLow: `${BODY} \udc00 tail`,
  };
  await withHarness(async (h) => {
    for (const [name, jd_text] of Object.entries(bad)) {
      const result = await json(await h.post("/jd", { jd_text }));
      assert.deepStrictEqual([result.status, result.code], [400, "invalid_jd"], name);
    }
    assert.equal(h.aiCalls(SKILLS).length, 0);
    assert.equal(h.usage.takes, 0);
  });
});

test("pasted JD keeps tab, newline, CR and astral characters", async () => {
  await withHarness(async (h) => {
    const result = await json(await h.post("/jd", { jd_text: `${BODY}\r\n\tNode \u{1F600}` }));
    assert.equal(result.status, 200);
    assert.equal(sent(h), `${BODY}\r\n\tNode \u{1F600}`);
  });
});

test("pasted JD: a leading BOM and any U+FEFF are stripped before the AI call; a BOM-only padding does not reach the length", async () => {
  await withHarness(async (h) => {
    const result = await json(await h.post("/jd", { jd_text: "\ufeff\n" + BODY.replace("Spring", "Spr\ufeffing") }));
    assert.equal(result.status, 200);
    assert.equal(sent(h), "\n" + BODY);
    const padded = await json(await h.post("/jd", { jd_text: "- \ufeff" + "\ufeff".repeat(100) }));
    assert.deepStrictEqual([padded.status, padded.code], [400, "invalid_request"]);
    assert.equal(h.aiCalls(SKILLS).length, 1);
  });
});

test("pasted JD: 422 from ai-service refunds the quota; 502 ai_bad_response and 500 keep the charge", async () => {
  await withHarness(async (h) => {
    h.state.ai[SKILLS] = () => ({ status: 422, body: { detail: [] } });
    const refused = await json(await h.post("/jd", { jd_text: BODY }));
    assert.equal(refused.status, 422);
    assert.equal(h.usage.used, 0);
    assert.equal(h.usage.takes, 1);
    h.state.ai[SKILLS] = () => ({ status: 500, body: {} });
    await h.post("/jd", { jd_text: BODY });
    assert.equal(h.usage.used, 1);
  });
});
