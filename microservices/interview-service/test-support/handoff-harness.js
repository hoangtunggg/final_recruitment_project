// The real /ai/start route (server.js) behind a hand-signed JWT, an in-memory session store (fake-session-store.js), a fake resume-service
// (consents + reviews/:id/handoff), a fake ai-service (capabilities with `features`, SSE /api/start) and a stubbed current job JD.
// state: what the fakes answer; calls: what they saw. Tests mutate state between calls.
const http = require("node:http");
const express = require("express");
const { token, openIdentityFixture, closeIdentityFixture } = require("./server-app");
const { createFakeSessionStore } = require("./fake-session-store");

process.env.AI_JSON_TIMEOUT_MS = "400";
process.env.RESUME_SERVICE_TIMEOUT_MS = "400";

const USER = "11111111-1111-4111-8111-111111111111";
const DOC = "22222222-2222-4222-8222-222222222222";
const REVIEW = "33333333-3333-4333-8333-333333333333";
const OTHER_REVIEW = "33333333-3333-4333-8333-444444444444";
const JOB = "44444444-4444-4444-8444-444444444444";
const MARKER = "marker-skill-zz";
const HANDOFF = {
  skills_strong: [{ skill: "node-js", evidence_ids: ["b1"] }],
  skills_weak: [{ skill: MARKER, evidence_ids: [] }],
  skills_missing: ["postgresql"],
};

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
const json = (res, status, body) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((resolve) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => resolve(Buffer.concat(c).toString())); });
const consent = (granted) => ({ granted, notice_version: granted ? "v1" : null, granted_at: granted ? "2026-12-01T00:00:00.123Z" : null });

function newState() {
  return {
    owner: USER, cvRaw: null, cv: true, handoffConsent: true, consentStatus: 200, reviewStatus: 200, revision: 2, current: 2, jobId: null, jdHash: "", reviewVersion: "rv1|handoff=on",
    interviewHandoff: HANDOFF, caps: { status: 200, version: "rv1|handoff=on", feature: true }, startAnswer: null, jobJd: { state: "ready", jdHash: "h1" },
    resumeGate: null, capsGate: null, startGate: null, calls: { resume: [], ai: [] }, logs: [],
  };
}

// `pool` (an own test schema): the REAL session / handoff stores run on it instead of the in-memory twin (race tests, SQL only).
async function startHandoffHarness({ handoff = true, studio = true, limit = 3, pool = null, deps: extraDeps = {} } = {}) {
  await openIdentityFixture();
  const state = newState();
  const resume = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    state.calls.resume.push({ path: url.pathname, query: url.search });
    if (url.pathname.includes("/consents/")) {
      if (state.consentStatus !== 200) return json(res, state.consentStatus, { success: false });
      return json(res, 200, { success: true, data: { cv_studio: state.cvRaw || consent(state.cv), interview_handoff: consent(state.handoffConsent) } });
    }
    await state.resumeGate?.();
    // Like the real route: no user_id = 400, a review of another user = the same 404 as an unknown one.
    const asked = url.searchParams.get("user_id");
    if (!asked) return json(res, 400, { success: false, code: "invalid_request" });
    if (asked !== state.owner) return json(res, 404, { success: false, code: "review_not_found" });
    if (state.reviewStatus !== 200) return json(res, state.reviewStatus, { success: false, code: "review_not_found" });
    json(res, 200, { success: true, data: {
      review_id: REVIEW, document_id: DOC, document_revision: state.revision, current_revision: state.current, jd_hash: state.jdHash, job_id: state.jobId,
      review_version: state.reviewVersion, degraded: false, interview_handoff: state.interviewHandoff,
    } });
  });
  const ai = http.createServer(async (req, res) => {
    const raw = await readBody(req);
    const path = new URL(req.url, "http://x").pathname;
    state.calls.ai.push({ path, headers: req.headers, raw });
    if (path === "/api/resume/capabilities") {
      await state.capsGate?.();
      if (state.caps.status !== 200) return json(res, state.caps.status, { error: "boom" });
      return json(res, 200, { review_version: state.caps.version, jd_extractor_version: "jdx-v1", features: { interview_handoff: state.caps.feature } });
    }
    await state.startGate?.();
    if (state.startAnswer) return json(res, state.startAnswer.status, state.startAnswer.body);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.end('event: plan\ndata: {"ok":true}\n\n');
  });
  process.env.RESUME_SERVICE_URL = `http://127.0.0.1:${await listen(resume)}`;
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${await listen(ai)}`;
  process.env.CV_STUDIO_ENABLED = studio ? "true" : "false";
  process.env.INTERVIEW_HANDOFF_ENABLED = handoff ? "true" : "false";
  require("../src/cv-studio/ai-json-client").resetCapabilitiesCache();
  const sessions = pool ? require("../src/session-store") : createFakeSessionStore({ limit });
  const deps = {
    ...(pool ? { currentJobJd: async () => state.jobJd } : { sessions, handoffStore: sessions, currentJobJd: async () => state.jobJd, previousResults: async () => null }),
    ...extraDeps,
  };
  const { router } = require("../src/server");
  const app = express();
  app.use(express.json());
  const record = (...a) => state.logs.push(require("node:util").inspect(a, { depth: 8, maxStringLength: null }));
  app.use((req, _res, next) => { req.id = "req-test-1"; req.log = { warn: record, error: record, info: record, debug: record }; next(); });
  app.use("/api/interviews", router(pool || {}, deps));
  const server = http.createServer(app);
  const base = `http://127.0.0.1:${await listen(server)}/api/interviews`;
  let n = 0;
  const start = (body = {}, init = {}) => fetch(`${base}/ai/start`, {
    method: "POST", headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" }, ...init,
    body: JSON.stringify({ session_id: `sess-handoff-${n += 1}`, track: "backend", ...body }),
  });
  const startFixed = (id, body = {}, headers = {}) => start({ session_id: id, ...body }, { headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json", ...headers } });
  const aiStarts = () => state.calls.ai.filter((c) => c.path === "/api/start");
  const sentBody = (i = 0) => JSON.parse(aiStarts()[i].raw);
  return {
    state, sessions, start, startFixed, aiStarts, sentBody, used: () => sessions.usedToday(pool, USER),
    row: (id) => sessions.rows?.get(id),
    sqlRow: async (id) => (await pool.query("SELECT * FROM interview_sessions WHERE session_id=$1", [id])).rows[0],
    async stop() { await close(server); await close(resume); await close(ai); await closeIdentityFixture(); delete process.env.INTERVIEW_HANDOFF_ENABLED; },
  };
}

const VICTIM = "99999999-9999-4999-8999-999999999999";

module.exports = { startHandoffHarness, VICTIM, USER, DOC, REVIEW, OTHER_REVIEW, JOB, MARKER, HANDOFF };
