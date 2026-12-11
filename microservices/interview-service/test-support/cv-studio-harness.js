// Shared fakes for the CV Studio tests: a fake resume-service and a fake ai-service on 127.0.0.1, an in-memory usage
// store with the same interface as src/cv-studio/usage-store.js, and the CV Studio router mounted behind a fake login.
// (Lives outside test/ so `node --test` does not load it as a test file.)
process.env.UPSTREAM_TIMEOUT_MS = "400";
process.env.AI_JSON_TIMEOUT_MS = "400";
process.env.INTERNAL_SERVICE_TOKEN = "svc-token";
process.env.AI_SERVICE_INTERNAL_TOKEN = "ai-token";
process.env.CV_STUDIO_DAILY_LIMIT = "3";
process.env.CV_STUDIO_JD_TIMEOUT_MS = "400";
process.env.JOB_SERVICE_TIMEOUT_MS = "400";

const http = require("node:http");
const express = require("express");
const { fakeJobService } = require("./fake-job-service");
const { fakeJdStore } = require("./fake-jd-store");

const USER = "11111111-1111-4111-8111-111111111111";
const DOC = "22222222-2222-4222-8222-222222222222";
const REVIEW_VERSION = "review-v1";
const REVIEW_ID = "33333333-3333-4333-8333-333333333333";
const JD_VERSION = "jdx-v1";
const RESUME = { schema_version: "1.0", basics: { full_name: "Test User" } };

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}
function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

// state: what the fakes answer; calls: what they saw. Tests mutate state (e.g. revoke consent in an AI hook).
function newState() {
  return {
    granted: true, consentStatus: 200, docStatus: 200, revision: 2, cached: null, putStatus: null, putNetworkError: false,
    reviewVersion: REVIEW_VERSION, capabilitiesStatus: 200,
    jdVersion: JD_VERSION, jobs: {}, jobStatus: null, jdDegraded: false, jdStructured: null,
    persist: false, saved: new Map(), latest: null, latestStatus: 200, latestDoc404: false, // persist: PUT stores, GET /reviews looks up by key
    ai: {}, // path -> (body, raw) => ({status, body}) | undefined for the default
    onAi: null,
    calls: { resume: [], ai: [], puts: [], jobs: [] },
    logs: [], // everything the router logged through req.log (as inspected strings)
  };
}

// The default /api/jd/skills answer; the skills are what a grounded extractor would return for the fixture job.
const jdAnswer = (state, over = {}) => ({
  jd_structured: state.jdStructured || {
    title: "Backend Developer", seniority: "middle", skills_required: [{ name: "Node.js", slug: "node-js" }, { name: "PostgreSQL", slug: "postgresql" }],
    skills_nice_to_have: [], responsibilities: ["Design services and review code."], years_experience: { min: 3, max: null },
  },
  flags: { degraded: state.jdDegraded, injection_suspected: false }, metadata: { jd_extractor_version: state.jdVersion }, ...over,
});

async function fakeResumeService(state) {
  const server = http.createServer(async (req, res) => {
    const raw = (await readBody(req)).toString();
    const url = new URL(req.url, "http://x");
    state.calls.resume.push({ method: req.method, path: url.pathname, query: url.search, token: req.headers["x-internal-service-token"], requestId: req.headers["x-request-id"] });
    if (state.consentStatus !== 200 && url.pathname.includes("/consents/")) return send(res, state.consentStatus, { success: false });
    if (url.pathname.includes("/consents/")) {
      return send(res, 200, { success: true, data: { cv_studio: { granted: state.granted, notice_version: "v1" }, interview_handoff: { granted: false } } });
    }
    if (url.pathname.includes("/documents/")) {
      if (state.docStatus !== 200) return send(res, state.docStatus, { success: false, code: "document_not_found" });
      if (!state.granted) return send(res, 403, { success: false, code: "consent_required" });
      return send(res, 200, { success: true, data: { id: DOC, revision: state.revision, title: "CV", content: state.content || RESUME, extraction_info: { source: "parsed" }, source_resume_id: null } });
    }
    if (url.pathname.endsWith("/reviews/latest")) { // internal latest-review lookup (phase 08)
      if (state.latestStatus !== 200) return send(res, state.latestStatus, { success: false });
      if (state.latestDoc404) return send(res, 404, { success: false, code: "document_not_found" });
      return state.latest ? send(res, 200, { success: true, data: state.latest }) : send(res, 404, { success: false, code: "review_not_found" });
    }
    if (req.method === "GET" && state.persist) { // a store keyed like resume-service's UNIQUE key
      const q = url.searchParams;
      const hit = state.saved.get([q.get("scope_key") ?? "resume", q.get("jd_hash"), q.get("document_revision"), q.get("review_version"), q.get("ui_language")].join("|"));
      return hit ? send(res, 200, { success: true, data: hit }) : send(res, 404, { success: false, code: "review_not_found" });
    }
    if (req.method === "GET") { // review cache lookup
      return state.cached ? send(res, 200, { success: true, data: state.cached }) : send(res, 404, { success: false, code: "review_not_found" });
    }
    const body = JSON.parse(raw);
    state.calls.puts.push(body);
    if (state.putNetworkError) return req.socket.destroy();
    if (state.putStatus) return send(res, state.putStatus.status, state.putStatus.body);
    if (!state.granted) return send(res, 403, { success: false, code: "consent_required" });
    if (body.document_revision !== state.revision) return send(res, 409, { success: false, code: "document_revision_conflict" });
    if (state.persist) {
      const id = `33333333-3333-4333-8333-${String(state.saved.size + 1).padStart(12, "0")}`;
      const scope = body.scope_key ?? "resume";
      state.saved.set([scope, body.jd_hash, body.document_revision, body.review_version, body.ui_language].join("|"), { review_id: id, document_revision: body.document_revision, degraded: body.degraded, result: body.result, ...(scope === "resume" ? {} : { scope_key: scope }) });
      return send(res, 200, { success: true, data: { review_id: id } });
    }
    send(res, 200, { success: true, data: { review_id: REVIEW_ID } });
  });
  return { server, port: await listen(server) };
}

async function fakeAiService(state) {
  const server = http.createServer(async (req, res) => {
    const raw = (await readBody(req)).toString("latin1");
    const path = new URL(req.url, "http://x").pathname;
    state.calls.ai.push({ method: req.method, path, token: req.headers["x-internal-token"], requestId: req.headers["x-request-id"], contentType: req.headers["content-type"], raw });
    if (path === "/api/resume/capabilities") {
      if (state.capabilitiesHang) return;
      if (state.capabilitiesStatus !== 200) return send(res, state.capabilitiesStatus, { error: "misconfigured" });
      return send(res, 200, { contract_version: "1.0", review_version: state.reviewVersion, jd_extractor_version: state.jdVersion });
    }
    await state.onAi?.(path);
    const handler = state.ai[path];
    const fallback = path === "/api/jd/skills" ? { status: 200, body: jdAnswer(state) } : { status: 200, body: { ok: path } };
    const answer = handler ? await handler(req.headers["content-type"]?.includes("json") ? JSON.parse(raw) : raw) : fallback;
    if (answer === "hang") return;
    if (answer === "reset") return req.socket.destroy(); // request received, connection dies before an answer
    send(res, answer.status, answer.body);
  });
  return { server, port: await listen(server) };
}

// In-memory twin of usage-store.js: take() is atomic by construction (no await between check and increment).
function fakeUsage(initial = 0) {
  const store = { used: initial, takes: 0, refunds: 0 };
  store.usedToday = async () => store.used;
  store.take = async (_db, _user, limit) => { store.takes += 1; if (store.used >= limit) return false; store.used += 1; return true; };
  store.refund = async () => { store.refunds += 1; store.used = Math.max(store.used - 1, 0); };
  return store;
}

// A 127.0.0.1 URL nothing listens on: connecting is refused (ECONNREFUSED), so the request provably never left.
async function deadUrl() {
  const probe = http.createServer();
  const port = await listen(probe);
  await close(probe);
  return `http://127.0.0.1:${port}`;
}

// Stand-in for jd-worker-usage.js on the request path: only the reclaim counter is used there.
const fakeWorkerUsage = () => { const usage = { reclaims: 0 }; usage.countReclaim = async () => { usage.reclaims += 1; }; return usage; };

async function startHarness({ usage = fakeUsage(), enabled = true, jd = true, store = fakeJdStore(), pool = {}, workerUsage = fakeWorkerUsage() } = {}) {
  const state = newState();
  const resume = await fakeResumeService(state);
  const ai = await fakeAiService(state);
  const job = await fakeJobService(state);
  process.env.RESUME_SERVICE_URL = `http://127.0.0.1:${resume.port}`;
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${ai.port}`;
  process.env.JOB_SERVICE_URL = `http://127.0.0.1:${job.port}`;
  process.env.CV_STUDIO_ENABLED = enabled ? "true" : "false";
  process.env.CV_STUDIO_JD_ENABLED = jd ? "true" : "false";
  const { cvStudioRouter } = require("../src/cv-studio/studio-routes");
  const { resetCapabilitiesCache } = require("../src/cv-studio/ai-json-client");
  resetCapabilitiesCache();
  const app = express();
  app.use(express.json());
  const record = (...args) => state.logs.push(require("node:util").inspect(args, { depth: 8, maxStringLength: null }));
  const log = { warn: record, error: record, info: record, debug: record };
  app.use((req, _res, next) => { req.user = { id: USER, role: "jobseeker" }; req.id = "req-test-1"; req.log = log; next(); });
  app.use("/cv-studio", cvStudioRouter(pool, { usage, jdStore: store, workerUsage }));
  const server = http.createServer(app);
  const base = `http://127.0.0.1:${await listen(server)}/cv-studio`;
  const post = (path, body) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const upload = (path = "/parse") => {
    const form = new FormData();
    form.append("file", new Blob(["%PDF-fake"], { type: "application/pdf" }), "cv.pdf");
    return fetch(base + path, { method: "POST", body: form });
  };
  const aiCalls = (path) => state.calls.ai.filter((c) => c.path === path);
  return {
    state, usage, store, workerUsage, base, post, upload, aiCalls, get: (path) => fetch(base + path),
    async stop() { await close(server); await close(resume.server); await close(ai.server); await close(job.server); },
  };
}

module.exports = { startHarness, jdAnswer, JD_VERSION, deadUrl, fakeUsage, USER, DOC, RESUME, REVIEW_VERSION, REVIEW_ID };
