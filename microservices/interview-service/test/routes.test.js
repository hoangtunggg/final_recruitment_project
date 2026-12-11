const test = require("node:test");
const assert = require("node:assert");
const { resolveRoute } = require("../src/upstream-proxy");

test("allowlist maps only the stateless helper endpoints", () => {
  assert.equal(resolveRoute("ai", "POST", "cv/parse"), "/api/cv/parse");
  assert.equal(resolveRoute("voice", "POST", "transcribe"), "/api/voice/transcribe");
  assert.equal(resolveRoute("ai", "POST", "track/detect"), "/api/track/detect");
  assert.equal(resolveRoute("ai", "GET", "track/detect"), null);
  assert.equal(resolveRoute("ai", "GET", "cv/parse"), null);
  assert.equal(resolveRoute("ai", "POST", "admin/reindex"), null);
  assert.equal(resolveRoute("other", "GET", "health"), null);
});

test("history paths are served by their own router, never by the AI passthrough", () => {
  // /history and /history/<id> must not resolve to an upstream route (server.js mounts the history router first).
  assert.equal(resolveRoute("ai", "GET", "history"), null);
  assert.equal(resolveRoute("ai", "GET", "history/x"), null);
  assert.equal(resolveRoute("history", "GET", "x"), null);
});

test("session endpoints and CV Studio AI routes are not in the allowlist map", () => {
  // The encoded-path bypass (/ai/st%61rt, /ai/resume/p%61rse) is tested through HTTP in server-passthrough.test.js:
  // here only the plain lookups, which must stay null.
  for (const step of ["start", "next-turn", "finalize"]) assert.equal(resolveRoute("ai", "POST", step), null);
  assert.equal(resolveRoute("ai", "GET", "resume/capabilities"), "/api/resume/capabilities");
  assert.equal(resolveRoute("ai", "POST", "resume/capabilities"), null);
  for (const step of ["parse", "review", "rewrite", "generate", "hints"]) {
    for (const method of ["GET", "POST"]) assert.equal(resolveRoute("ai", method, `resume/${step}`), null);
  }
});

test("UPSTREAMS is exported for the CV Studio clients", () => {
  const { UPSTREAMS } = require("../src/upstream-proxy");
  assert.equal(typeof UPSTREAMS.ai.url, "function");
  assert.equal(typeof UPSTREAMS.ai.token, "function");
});
