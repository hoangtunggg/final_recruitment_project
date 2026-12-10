// POST /cv-studio/documents/:id/generate (phase 13): flag, size, validation, order, quota, errors, consent race.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, fakeUsage, DOC, USER } = require("../test-support/cv-studio-harness");

const PATH = "/api/resume/generate";
const CONTENT = { schema_version: "1.0", basics: { full_name: "Test User" }, experience: [{ id: "exp_1", bullets: [] }] };
const FACT = { id: "f1", text: "Reduced build time" };
const BULLET = { section: "experience", item_id: "exp_1", bullet_id: null, field: "bullets" };
const SUMMARY = { section: "basics", item_id: null, bullet_id: null, field: "summary" };
const BODY = { revision: 2, task: "bullet", target: BULLET, user_facts: [FACT], ui_language: "en" };
const READY = {
  variant: { text: "x" }, sources: [{ ref: "f1" }], suggestion_status: "ready", reason_code: null, message: "ok", metadata: { generation_version: "g1" },
};
const NOT_SUPPORTED = { variant: null, sources: [], suggestion_status: "not_supported", reason_code: "insufficient_facts", message: "no", metadata: {} };

async function withHarness(run, { flag = "true", usage } = {}) {
  process.env.CV_STUDIO_GENERATE_ENABLED = flag;
  process.env.CV_STUDIO_DAILY_LIMIT = "50";
  const h = await startHarness({ usage });
  h.state.content = CONTENT;
  h.state.ai[PATH] = () => ({ status: 200, body: READY });
  try { await run(h); } finally { process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_GENERATE_ENABLED; await h.stop(); }
}
const generate = (h, extra = {}, id = DOC) => h.post(`/documents/${id}/generate`, { ...BODY, ...extra });
const untouched = (h) => { assert.equal(h.aiCalls(PATH).length, 0); assert.equal(h.usage.takes, 0); };

test("generate: flag off -> 404 before anything, even for an invalid body", async () => {
  await withHarness(async (h) => {
    const response = await h.post(`/documents/${DOC}/generate`, { junk: true });
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, "cv_studio_generate_disabled");
    assert.equal(h.state.calls.resume.length, 0);
    untouched(h);
  }, { flag: "false" });
});

test("generate: happy path sends the exact AI body, answers no-store, touches no review store", async () => {
  await withHarness(async (h) => {
    const response = await generate(h);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.deepEqual(await response.json(), { success: true, data: { document_revision: 2, ...READY } });
    assert.deepEqual(JSON.parse(h.aiCalls(PATH)[0].raw), { resume: CONTENT, task: "bullet", target: BULLET, user_facts: [FACT], ui_language: "en" });
    assert.equal(h.usage.takes, 1);
    assert.equal(h.state.calls.puts.length, 0);
    assert.equal(h.state.calls.resume.filter((c) => c.path.endsWith("/studio/reviews")).length, 0);
    assert.equal(h.state.calls.resume.some((c) => c.path.includes("/consents/")), true);
  });
});

test("generate: summary with no facts is allowed; status not_supported still costs the unit", async () => {
  await withHarness(async (h) => {
    h.state.ai[PATH] = () => ({ status: 200, body: NOT_SUPPORTED });
    const response = await generate(h, { task: "summary", target: SUMMARY, user_facts: [] });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.suggestion_status, "not_supported");
    assert.equal(h.usage.used, 1);
    assert.equal(h.usage.refunds, 0);
  });
});

test("generate: validation table -> 400, no calls", async () => {
  await withHarness(async (h) => {
    const facts = (n) => Array.from({ length: n }, (_, i) => ({ id: `f${i + 1}`, text: "t" }));
    const bad = [
      { revision: 0 }, { revision: "2" }, { task: "rewrite" }, { ui_language: "fr" }, { resume: {} }, { jd_structured: {} }, { job_id: "x" },
      { target: { ...BULLET, section: "education" } }, { target: { ...BULLET, item_id: null } }, { target: { ...BULLET, bullet_id: "b1" } },
      { target: { ...BULLET, field: "summary" } }, { target: { ...BULLET, extra: 1 } }, { target: "x" },
      { user_facts: [] }, { user_facts: facts(6) }, { user_facts: [FACT, FACT] }, { user_facts: [{ id: "f1", text: "   " }] },
      { user_facts: [{ id: "f1", text: "a".repeat(501) }] }, { user_facts: [{ id: "F 1", text: "x" }] }, { user_facts: [{ id: "f1", text: "x", extra: 1 }] },
      { user_facts: "x" }, { task: "summary", target: BULLET }, { task: "summary", target: { ...SUMMARY, item_id: "exp_1" } },
    ];
    for (const extra of bad) {
      const response = await generate(h, extra);
      assert.equal(response.status, 400, JSON.stringify(extra));
      assert.equal((await response.json()).code, "invalid_request");
    }
    assert.equal(h.state.calls.resume.length, 0);
    untouched(h);
  });
});

test("generate: 500 code points of text are fine; a non-uuid id is 404", async () => {
  await withHarness(async (h) => {
    assert.equal((await generate(h, { user_facts: [{ id: "f1", text: "\u{1F600}".repeat(500) }] })).status, 200);
    assert.equal((await generate(h, {}, "nope")).status, 404);
  });
});

test("generate: body over 16 KiB -> 413 by content-length and when chunked", async () => {
  await withHarness(async (h) => {
    const big = { ...BODY, pad: "x".repeat(17000) };
    assert.equal((await h.post(`/documents/${DOC}/generate`, big)).status, 413);
    const chunked = await fetch(`${h.base}/documents/${DOC}/generate`, {
      method: "POST", headers: { "Content-Type": "application/json" }, duplex: "half",
      body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify(big))); c.close(); } }),
    });
    assert.equal(chunked.status, 413);
    assert.equal((await chunked.json()).code, "request_too_large");
    assert.equal(h.state.calls.resume.length, 0);
    untouched(h);
  });
});

test("generate: document 404 / consent 403 / unavailable 503 / stale 409 -> no quota, no AI", async () => {
  await withHarness(async (h) => {
    h.state.docStatus = 404;
    assert.equal((await generate(h)).status, 404);
    h.state.docStatus = 200;
    h.state.granted = false;
    assert.equal((await generate(h)).status, 403);
    h.state.granted = true;
    h.state.docStatus = 500;
    assert.equal((await generate(h)).status, 503);
    h.state.docStatus = 200;
    h.state.revision = 5;
    const stale = await generate(h);
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).details.current_revision, 5);
    untouched(h);
  });
});

test("generate: missing item -> 422 item_not_found before quota; quota exhausted -> 429", async () => {
  await withHarness(async (h) => {
    const response = await generate(h, { target: { ...BULLET, item_id: "nope" } });
    assert.equal(response.status, 422);
    assert.equal((await response.json()).code, "item_not_found");
    untouched(h);
  });
  await withHarness(async (h) => {
    const response = await generate(h);
    assert.equal(response.status, 429);
    assert.equal((await response.json()).code, "cv_studio_quota_exceeded");
    assert.equal(h.aiCalls(PATH).length, 0);
  }, { usage: fakeUsage(50) });
});

test("generate: AI 404 / 422 / resume_busy are refunded; 500 and timeout are not", async () => {
  await withHarness(async (h) => {
    h.state.ai[PATH] = () => ({ status: 404, body: { error: "feature_disabled" } });
    let response = await generate(h);
    assert.equal(response.status, 404);
    assert.equal((await response.json()).code, "cv_studio_generate_disabled");
    h.state.ai[PATH] = () => ({ status: 422, body: { error: "invalid_request", message: "boom", details: { a: 1 } } });
    response = await generate(h);
    assert.equal(response.status, 422);
    assert.deepEqual(Object.keys(await response.json()).sort(), ["code", "error", "success"]);
    h.state.ai[PATH] = () => ({ status: 503, body: { error: "resume_busy" } });
    assert.equal((await generate(h)).status, 503);
    assert.equal(h.usage.refunds, 3);
    assert.equal(h.usage.used, 0);
    h.state.ai[PATH] = () => ({ status: 500, body: { error: "x" } });
    assert.equal((await generate(h)).status, 502);
    h.state.ai[PATH] = () => ({ status: 503, body: { error: "other", message: "secret" } });
    response = await generate(h);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "ai_unavailable");
    h.state.ai[PATH] = () => "hang";
    assert.equal((await generate(h)).status, 504);
    assert.equal(h.usage.refunds, 3);
    assert.equal(h.usage.used, 3);
  }, { usage: fakeUsage(0) });
});

test("generate: a bad AI shape -> 502 ai_bad_response, no refund", async () => {
  await withHarness(async (h) => {
    const bad = [
      { ...READY, variant: null }, { ...READY, sources: [] }, { ...NOT_SUPPORTED, variant: { text: "x" } }, { ...READY, suggestion_status: "weird" },
      { ...READY, message: 3 }, { ...READY, metadata: null }, { ...NOT_SUPPORTED, sources: [{ ref: "f1" }] },
    ];
    for (const body of bad) {
      h.state.ai[PATH] = () => ({ status: 200, body });
      const response = await generate(h);
      assert.equal(response.status, 502, JSON.stringify(body));
      assert.equal((await response.json()).code, "ai_bad_response");
    }
    assert.equal(h.usage.refunds, 0);
  }, { usage: fakeUsage(0) });
  void USER;
});

test("generate: consent revoked during the AI call -> 403 and no variant; re-check unavailable -> 503", async () => {
  await withHarness(async (h) => {
    h.state.onAi = async (path) => { if (path === PATH) h.state.granted = false; };
    const response = await generate(h);
    assert.equal(response.status, 403);
    const text = JSON.stringify(await response.json());
    assert.equal(text.includes("variant"), false);
    assert.equal(h.usage.used, 1);
  });
  await withHarness(async (h) => {
    h.state.onAi = async (path) => { if (path === PATH) h.state.consentStatus = 500; };
    const response = await generate(h);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "consent_unavailable");
  });
});
