// POST /cv-studio/documents/:id/hints (phase 13): flag, body, order, no quota, nothing stored, AI errors, shape, consent race, logs.
const test = require("node:test");
const assert = require("node:assert/strict");
const { startHarness, fakeUsage, DOC } = require("../test-support/cv-studio-harness");
const { READY, bullet } = require("../test-support/hints-fixtures");

const PATH = "/api/resume/hints";
const MARK = "ZQXMARK-private-cv-text";
const CONTENT = { schema_version: "1.0", basics: { full_name: MARK }, experience: [{ id: "exp_1", bullets: [{ id: "b_1", text: `I helped ${MARK}` }] }] };

async function withHarness(run, { flag = "true", usage } = {}) {
  process.env.CV_STUDIO_HINTS_ENABLED = flag;
  process.env.CV_STUDIO_DAILY_LIMIT = "50";
  const h = await startHarness({ usage });
  h.state.content = CONTENT;
  h.state.ai[PATH] = () => ({ status: 200, body: READY });
  try { await run(h); } finally { process.env.CV_STUDIO_DAILY_LIMIT = "3"; delete process.env.CV_STUDIO_HINTS_ENABLED; delete process.env.CV_STUDIO_HINTS_TIMEOUT_MS; await h.stop(); }
}
const hints = (h, body = { revision: 2 }, id = DOC) => h.post(`/documents/${id}/hints`, body);
const untouched = (h) => { assert.equal(h.aiCalls(PATH).length, 0); assert.equal(h.usage.takes, 0); };
const code = async (response) => (await response.json()).code;

test("hints: flag off -> 404 before anything, even for an invalid body", async () => {
  await withHarness(async (h) => {
    const response = await hints(h, { junk: true });
    assert.equal(response.status, 404);
    assert.equal(await code(response), "cv_studio_hints_disabled");
    assert.equal(h.state.calls.resume.length, 0);
    untouched(h);
  }, { flag: "false" });
});

test("hints: happy path sends only the resume, takes no quota, stores nothing, answers no-store", async () => {
  await withHarness(async (h) => {
    const response = await hints(h);
    assert.equal(response.status, 200);
    assert.match(response.headers.get("cache-control"), /private, no-store/);
    assert.deepEqual(await response.json(), { success: true, data: { document_revision: 2, ...READY } });
    assert.deepEqual(JSON.parse(h.aiCalls(PATH)[0].raw), { resume: CONTENT });
    assert.equal(h.usage.takes, 0);
    assert.equal(h.usage.refunds, 0);
    assert.equal(h.state.calls.puts.length, 0);
    assert.equal(h.state.calls.resume.filter((c) => c.path.endsWith("/studio/reviews")).length, 0);
  });
});

test("hints: an exhausted daily quota does not matter (hints are free)", async () => {
  await withHarness(async (h) => {
    assert.equal((await hints(h)).status, 200);
    assert.equal(h.usage.takes, 0);
  }, { usage: fakeUsage(50) });
});

test("hints: body other than exactly {revision} -> 400 invalid_request, no calls", async () => {
  await withHarness(async (h) => {
    const bad = [{}, { revision: 0 }, { revision: "2" }, { revision: 1.5 }, { revision: 2, resume: {} }, { revision: 2, extra: 1 }, { revision: 2, ui_language: "vi" }, []];
    for (const body of bad) {
      const response = await hints(h, body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal(await code(response), "invalid_request");
    }
    assert.equal(h.state.calls.resume.length, 0);
    untouched(h);
  });
});

test("hints: a non-uuid id is 404 document_not_found", async () => {
  await withHarness(async (h) => {
    const response = await hints(h, { revision: 2 }, "nope");
    assert.equal(response.status, 404);
    assert.equal(await code(response), "document_not_found");
    untouched(h);
  });
});

test("hints: document 404 / consent 403 / unavailable 503 / stale 409 -> no AI", async () => {
  await withHarness(async (h) => {
    h.state.docStatus = 404;
    assert.equal((await hints(h)).status, 404);
    h.state.docStatus = 200;
    h.state.granted = false;
    assert.equal((await hints(h)).status, 403);
    h.state.granted = true;
    h.state.docStatus = 500;
    assert.equal((await hints(h)).status, 503);
    h.state.docStatus = 200;
    h.state.revision = 5;
    const stale = await hints(h);
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).details.current_revision, 5);
    untouched(h);
  });
});

test("hints: AI 404 -> cv_studio_hints_disabled; 422 -> fixed invalid_request; others map; nothing is refunded", async () => {
  await withHarness(async (h) => {
    const answer = async (status, body) => { h.state.ai[PATH] = () => ({ status, body }); return hints(h); };
    let response = await answer(404, { error: "feature_disabled" });
    assert.equal(response.status, 404);
    assert.equal(await code(response), "cv_studio_hints_disabled");
    response = await answer(422, { error: "invalid_request", message: MARK, details: { a: MARK } });
    assert.equal(response.status, 422);
    const body = await response.json();
    assert.deepEqual(Object.keys(body).sort(), ["code", "error", "success"]);
    assert.equal(body.code, "invalid_request");
    assert.equal(JSON.stringify(body).includes(MARK), false);
    response = await answer(503, { error: "resume_busy" });
    assert.equal(await code(response), "resume_busy");
    response = await answer(503, { error: "other", message: MARK });
    assert.equal(await code(response), "ai_unavailable");
    response = await answer(401, {});
    assert.equal(await code(response), "upstream_misconfigured");
    response = await answer(500, { error: "x", message: MARK });
    assert.equal(response.status, 502);
    assert.equal(await code(response), "ai_error");
    assert.equal(h.usage.takes, 0);
    assert.equal(h.usage.refunds, 0);
  });
});

test("hints: timeout -> 504 ai_timeout; a 2xx that is not JSON -> 502 ai_bad_response", async () => {
  process.env.CV_STUDIO_HINTS_TIMEOUT_MS = "150";
  await withHarness(async (h) => {
    h.state.ai[PATH] = () => "hang";
    const slow = await hints(h);
    assert.equal(slow.status, 504);
    assert.equal(await code(slow), "ai_timeout");
    h.state.ai[PATH] = () => ({ status: 200, body: "not json" });
    const odd = await hints(h);
    assert.equal(odd.status, 502);
    assert.equal(await code(odd), "ai_bad_response");
  });
});

test("hints: consent revoked during the AI call -> 403 and no hints; re-check unavailable -> 503", async () => {
  await withHarness(async (h) => {
    h.state.onAi = async (path) => { if (path === PATH) h.state.granted = false; };
    const response = await hints(h);
    assert.equal(response.status, 403);
    const text = JSON.stringify(await response.json());
    assert.equal(text.includes("hints_version"), false);
    assert.equal(h.usage.takes, 0);
  });
  await withHarness(async (h) => {
    h.state.onAi = async (path) => { if (path === PATH) h.state.consentStatus = 500; };
    const response = await hints(h);
    assert.equal(response.status, 503);
    assert.equal(await code(response), "consent_unavailable");
  });
});

test("hints: logs carry no CV text or hint text, on 200, 422, 502 and 403", async () => {
  await withHarness(async (h) => {
    await hints(h);
    h.state.ai[PATH] = () => ({ status: 422, body: { error: "invalid_request", message: MARK } });
    await hints(h);
    h.state.ai[PATH] = () => ({ status: 200, body: { ...READY, hints: [{ ...bullet("bullet_weak_verb"), message: { vi: MARK, en: MARK, x: MARK } }] } });
    await hints(h);
    h.state.granted = false;
    await hints(h);
    const logs = h.state.logs.join("\n");
    assert.equal(logs.includes(MARK), false);
    assert.equal(logs.includes("Thông điệp cố định"), false);
  });
});
