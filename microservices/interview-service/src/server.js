// interview-service: backend-for-frontend between the JobPortal web app and the AI repo's ai-service / voice-service.
// - JWT required (candidates and admins); the internal tokens of the AI services stay here, never in the browser.
// - Each ai-service session id is bound to the user who started it, so nobody can drive or read another user's
//   interview by guessing its id.
// - Daily budgets per user (sessions + paid helper calls): registration is open, every call spends LLM / speech credit.
// The three session endpoints exist ONLY as explicit routes below; the passthrough allowlist never contains them,
// so an encoded path (e.g. /ai/st%61rt) cannot reach ai-service around the quota / ownership checks.
// History: the browser sends the candidate's answers inside the finalize body; they are stripped before ai-service
// sees the body and saved together with the report once ai-service accepted the finalize (history-store.js).
// Roadmap across sessions: the finalize body gets `previous_roadmap` built from this service's own database; the
// browser's value is never forwarded.
const express = require("express");
const { createService, roles, asyncHandler } = require("@jobportal/service-kit");
const { resolveRoute, forward } = require("./upstream-proxy");
const store = require("./session-store");
const { SESSION_ID } = store;
const { historyRouter } = require("./history-routes");
const { cvStudioRouter } = require("./cv-studio/studio-routes");
const { cvStudioJsonErrors } = require("./cv-studio/json-errors");
const { saveFinalized } = require("./history-store");
const { sanitizeAnswers, sanitizeDuration, sanitizeEndReason, parseReport } = require("./history-answers");
const { buildFinalizeUpstream } = require("./previous-roadmap");
const { createInterviewConsumer } = require("./event-consumer");
const { createJdWorker: defaultJdWorker } = require("./cv-studio/jd-extraction-worker");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAIM_ERRORS = {
  forbidden: [403, "Session belongs to another user", "session_forbidden"],
  reused: [409, "This session id was already used; start a new session", "session_id_reused"],
  quota: [429, `Daily limit of ${store.DAILY_LIMIT} interview sessions reached`, "interview_quota_exceeded"],
};

function router(pool) {
  const r = express.Router();
  r.use(...roles("jobseeker", "admin")); // roles() includes JWT verification

  r.get("/quota", asyncHandler(async (req, res) => {
    const used = await store.usedToday(pool, req.user.id);
    const limit = store.DAILY_LIMIT;
    res.json({ success: true, data: { limit, used, remaining: Math.max(limit - used, 0) } });
  }));

  r.post("/ai/start", asyncHandler(async (req, res) => {
    const sessionId = req.body?.session_id;
    if (typeof sessionId !== "string" || !SESSION_ID.test(sessionId)) {
      return res.status(400).json({ success: false, error: "session_id must be 8-128 characters [A-Za-z0-9_-]" });
    }
    const claim = await store.claimSession(pool, {
      sessionId,
      userId: req.user.id,
      track: String(req.body.track || "").slice(0, 64) || null,
      level: String(req.body.level || "").slice(0, 32) || null,
      jobId: typeof req.body.job_id === "string" && UUID.test(req.body.job_id) ? req.body.job_id : null,
      jobTitle: typeof req.body.job_title === "string" ? req.body.job_title.trim().slice(0, 200) || null : null,
    });
    const error = CLAIM_ERRORS[claim.status];
    if (error) return res.status(error[0]).json({ success: false, error: error[1], code: error[2] });

    const { job_id: _jobId, job_title: _jobTitle, ...upstreamBody } = req.body; // ours; ai-service rejects unknown fields
    req.body = upstreamBody;
    const response = await forward(req, res, "ai", "/api/start");
    // Rejected start (bad track, ai-service down...): give the slot back, but only if THIS request created it.
    if (claim.status === "new" && !response?.ok) {
      await store.quietly(req.log, "quota refund", () => store.refundSession(pool, sessionId, req.user.id));
    }
  }));

  // Later turns: only the owner of the session may continue or finalize it.
  r.post("/ai/next-turn", asyncHandler(async (req, res) => {
    if (!(await store.ownsSession(pool, req.body?.session_id, req.user.id))) {
      return res.status(404).json({ success: false, error: "Interview session not found" });
    }
    await forward(req, res, "ai", "/api/next-turn");
  }));

  r.post("/ai/finalize", asyncHandler(async (req, res) => {
    const sessionId = req.body?.session_id;
    if (!(await store.ownsSession(pool, sessionId, req.user.id))) {
      return res.status(404).json({ success: false, error: "Interview session not found" });
    }
    // answers are ours (ai-service rejects unknown fields); a previous_roadmap from the browser is dropped and the
    // one built from our own database is attached instead (previous-roadmap.js).
    const { answers, upstreamBody } = await buildFinalizeUpstream(pool, req.body, req.user.id, req.log);
    req.body = upstreamBody;
    // Buffered (not streamed): the report is needed here to save it. Saving again on a retry just overwrites.
    const response = await forward(req, res, "ai", "/api/finalize", { buffer: true });
    if (response?.ok) {
      await store.quietly(req.log, "save interview history", () => saveFinalized(pool, {
        sessionId,
        report: parseReport(response.text),
        durationS: sanitizeDuration(upstreamBody.duration_s),
        endReason: sanitizeEndReason(upstreamBody.end_reason),
        answers: sanitizeAnswers(answers),
      }));
    }
  }));

  r.use(historyRouter(pool)); // before the passthrough below, or /history/<id> would be looked up as an AI route
  // CV Studio: parse / review / rewrite have their own consent + quota checks and are NOT in the allowlist below.
  r.use("/cv-studio", cvStudioRouter(pool));

  // Stateless paid helpers (CV / JD parsing, STT phrases, speech): allowlisted passthrough with a daily budget.
  r.all("/:target/*path", asyncHandler(async (req, res) => {
    const upstreamPath = resolveRoute(req.params.target, req.method, [].concat(req.params.path).join("/"));
    if (!upstreamPath) return res.status(404).json({ success: false, error: "Route not found" });
    if (req.method === "POST" && !(await store.takeHelperCall(pool, req.user.id))) {
      return res.status(429).json({ success: false, error: "Daily AI helper limit reached", code: "interview_helper_quota_exceeded" });
    }
    await forward(req, res, req.params.target, upstreamPath);
  }));
  return [cvStudioJsonErrors, r]; // app.use() takes the array: the error handler is the first layer (json-errors.js)
}

// Startup order: service (HTTP) -> the single event consumer -> the JD extraction worker (off unless its flag is on).
async function boot(service, { createEventConsumer, createJdWorker = defaultJdWorker } = {}) {
  await service.start();
  const consumer = createInterviewConsumer({ pool: service.pool, logger: service.logger, ...(createEventConsumer ? { createEventConsumer } : {}) });
  await consumer.start();
  const worker = createJdWorker({ pool: service.pool, logger: service.logger });
  worker.start();
  return { consumer, worker };
}

module.exports = { router, boot };

// Required by the tests without starting the service (no database, no port).
if (require.main === module) {
  const service = createService({ name: "interview-service", mount: "/api/interviews", router });
  boot(service).catch((error) => { service.logger.fatal({ err: error }, "startup failed"); process.exit(1); });
}
