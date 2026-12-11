// Opt-in (about 77 s): the production upstream timeout (120 s) lets an OCR parse that takes 75.5 s come back as 200.
// Run by hand once per PR, never in CI:  CV_STUDIO_LONG_TESTS=1 node --test test/cv-studio-parse-long.test.js
const test = require("node:test");
const assert = require("node:assert");

const enabled = process.env.CV_STUDIO_LONG_TESTS === "1";
const BODY = { contract_version: "1.0", resume: {}, warnings: [] };

test("a 75.5 s ai-service parse is answered 200 with the body, consent re-checked once afterwards", { skip: !enabled, timeout: 100000 }, async () => {
  const { startHarness } = require("../test-support/cv-studio-harness");
  // The harness sets UPSTREAM_TIMEOUT_MS=400 on load; upstream-proxy reads it when first required (inside startHarness), so clear it first.
  delete process.env.UPSTREAM_TIMEOUT_MS;
  const { startParseFake, bytes } = require("../test-support/parse-stream-fake");
  const h = await startHarness();
  const fake = await startParseFake({ answer: { status: 200, body: BODY }, delayMs: 75500 });
  process.env.AI_SERVICE_URL = fake.url;
  try {
    const form = new FormData();
    form.append("file", new Blob([bytes(1024)], { type: "image/png" }), "scan.png");
    const started = Date.now();
    const response = await fetch(`${h.base}/parse`, { method: "POST", body: form });
    const elapsed = Date.now() - started;
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, data: BODY });
    assert.ok(elapsed >= 75000 && elapsed < 77000, `elapsed ${elapsed} ms`);
    assert.equal(h.state.calls.resume.filter((c) => c.path.includes("/consents/")).length, 2, "consent before and after the answer");
    assert.equal(h.usage.used, 1);
  } finally { await fake.stop(); await h.stop(); }
});
