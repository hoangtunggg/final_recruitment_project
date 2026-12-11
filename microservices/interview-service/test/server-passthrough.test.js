// The real router of server.js: what the passthrough allowlist lets through, and that CV Studio is mounted ahead of it.
const test = require("node:test");
const assert = require("node:assert");
const { startServerApp } = require("../test-support/server-app");

const BLOCKED = [
  "/ai/resume/parse", "/ai/resume/review", "/ai/resume/rewrite", "/ai/resume/generate", "/ai/resume/hints",
  "/ai/resume/p%61rse", "/ai/resume/%70arse", "/ai/resume/r%65view", "/ai/resume/re%77rite",
  "/ai/resume%2Fparse", "/ai/resume%2fparse", "/ai/jd/sk%69lls", "/ai/st%61rt", "/ai/next%2Dturn", "/ai/fin%61lize",
];

test("encoded or plain paths to CV Studio AI routes and session endpoints never reach ai-service through the passthrough", async () => {
  const app = await startServerApp();
  try {
    for (const path of BLOCKED) {
      for (const method of ["POST", "GET"]) {
        const res = await app.call(method, path, method === "POST" ? {} : undefined);
        assert.ok([400, 404].includes(res.status), `${method} ${path} -> ${res.status}`);
      }
    }
    assert.deepStrictEqual(app.seen, [], "ai-service was called");
  } finally { await app.stop(); }
});

test("GET /ai/resume/capabilities is the one CV Studio route the allowlist forwards (with the request id)", async () => {
  const app = await startServerApp();
  try {
    const res = await app.call("GET", "/ai/resume/capabilities");
    assert.equal(res.status, 200);
    assert.deepStrictEqual(app.seen.map((c) => [c.method, c.url]), [["GET", "/api/resume/capabilities"]]);
    assert.equal((await app.call("POST", "/ai/resume/capabilities", {})).status, 404);
    assert.equal(app.seen.length, 1);
  } finally { await app.stop(); }
});

test("/cv-studio is mounted before the catch-all: its own 404 code, not the passthrough's", async () => {
  const off = await startServerApp({ flag: "false" });
  try {
    const res = await off.call("GET", "/cv-studio/quota");
    assert.equal(res.status, 404);
    assert.equal((await res.json()).code, "cv_studio_disabled");
  } finally { await off.stop(); }
  const on = await startServerApp({ flag: "true" });
  try {
    const bad = await on.call("POST", "/cv-studio/documents/not-a-uuid/review", { revision: 1, ui_language: "en" });
    assert.equal(bad.status, 404);
    assert.equal((await bad.json()).code, "document_not_found");
    assert.deepStrictEqual(on.seen, []);
  } finally { await on.stop(); }
});

test("POST /ai/start never forwards a handoff, interview_handoff or handoff_review_id from the browser (flag off and on)", async () => {
  const { createFakeSessionStore } = require("../test-support/fake-session-store");
  for (const on of ["false", "true"]) {
    process.env.INTERVIEW_HANDOFF_ENABLED = on;
    const sessions = createFakeSessionStore();
    const app = await startServerApp({ flag: "true", deps: { sessions, handoffStore: sessions } });
    try {
      const forged = { skills_weak: [{ skill: "forged-marker", evidence_ids: [] }], skills_strong: [], skills_missing: [] };
      const res = await app.call("POST", "/ai/start", { session_id: `sess-pass-${on}-1`, track: "backend", handoff: forged, interview_handoff: forged });
      assert.equal(res.status, 200);
      assert.equal(app.seen.length, 1);
      const sent = JSON.parse(app.seen[0].body);
      assert.deepStrictEqual(Object.keys(sent).sort(), ["session_id", "track"]);
    } finally { await app.stop(); delete process.env.INTERVIEW_HANDOFF_ENABLED; }
  }
});
