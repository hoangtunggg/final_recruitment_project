// ai-json-client: jd_extractor_version from capabilities (cached, never fetched by peek) and a per-call timeout.
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

test("capabilities carry jd_extractor_version; peek never fetches; callAi accepts timeoutMs", async (t) => {
  let hits = 0;
  let version = "jd-v1";
  const server = http.createServer((req, res) => {
    hits += 1;
    if (req.url === "/slow") return; // never answers
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ review_version: "r1", jd_extractor_version: version }));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
  t.after(() => { server.closeAllConnections?.(); server.close(); });
  const ai = require("../src/cv-studio/ai-json-client");
  ai.resetCapabilitiesCache();

  assert.equal(ai.peekJdExtractorVersion(), null);
  assert.equal(hits, 0);
  assert.deepEqual(await ai.getJdExtractorVersion(), { version: "jd-v1" });
  assert.equal(ai.peekJdExtractorVersion(), "jd-v1");
  assert.equal((await ai.getReviewVersion()).version, "r1");
  assert.equal(hits, 1); // one capabilities call serves both

  ai.resetCapabilitiesCache();
  version = null;
  const missing = await ai.getJdExtractorVersion();
  assert.equal(missing.failure.status, 503);
  assert.equal(missing.failure.body.code, "contract_version_mismatch");
  assert.equal((await ai.getReviewVersion()).version, "r1"); // no-JD routes are unaffected

  const started = Date.now();
  const slow = await ai.callAi("/slow", { method: "GET", timeoutMs: 150 });
  assert.equal(slow.error, "timeout");
  assert.ok(Date.now() - started < 2000);
});
