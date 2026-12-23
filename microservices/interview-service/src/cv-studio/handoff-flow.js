// POST /ai/start: quota claim -> (with a review) checks -> kind lock -> stream from ai-service -> refund on failure.
// The browser's `handoff`, `interview_handoff`, `handoff_review_id` and `previous_results` never reach ai-service, in every flag state: the AI `handoff`
// is built from the stored review only (handoff-access.js). Flag off (interview.handoff.enabled + cv_studio.enabled) = the old flow.
const { isUuid, runtimeSettings } = require("@jobportal/service-kit");
const { forward } = require("../upstream-proxy");
const sessions = require("../session-store");
const handoffStore = require("./handoff-store");
const resumeClient = require("./resume-client");
const aiClient = require("./ai-json-client");
const jobClient = require("./job-client");
const jdStore = require("./jd-extraction-store");
const { currentJobJd } = require("./jd-selection");
const { checkHandoff } = require("./handoff-access");
const { failure, send } = require("./failure");
const { loadPreviousResults } = require("../previous-results");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLAIM_ERRORS = {
  forbidden: [403, "Session belongs to another user", "session_forbidden"],
  reused: [409, "This session id was already used; start a new session", "session_id_reused"],
  // a getter: the limit in the message is the one in force now, not the one at module load
  get quota() { return [429, `Daily limit of ${sessions.dailyLimit()} interview sessions reached`, "interview_quota_exceeded"]; },
};
// Admin screen value -> env -> default, with the parent rule (cv_studio.enabled) applied by the reader: the old two-env check.
const handoffEnabled = () => runtimeSettings.get("interview.handoff.enabled");

function defaults(pool) {
  return {
    sessions, handoffStore, previousResults: loadPreviousResults, resume: resumeClient, ai: aiClient,
    currentJobJd: (jobId, signal, ctx) => currentJobJd({ store: jdStore, jobs: jobClient, pool, jobId, ctx, signal }),
  };
}

const retryMismatch = () => failure(409, "handoff_retry_mismatch", "This session id was started with another CV review; use a new session");
const consentRevoked = () => failure(403, "handoff_consent_required", "Consent is required to use the CV review in an interview", { reason: "revoked" });
const checkUnavailable = () => failure(503, "handoff_check_unavailable", "The CV review could not be checked; try again");

function exposeHandoffStatus(res) {
  res.setHeader("X-Handoff-Status", "unavailable");
  const exposed = String(res.getHeader("Access-Control-Expose-Headers") || "");
  if (!/x-handoff-status/i.test(exposed)) res.setHeader("Access-Control-Expose-Headers", exposed ? `${exposed}, X-Handoff-Status` : "X-Handoff-Status");
}

async function startInterview({ pool, req, res, deps: injected = {} }) {
  const deps = { ...defaults(pool), ...injected };
  const sessionId = req.body?.session_id;
  if (typeof sessionId !== "string" || !sessions.SESSION_ID.test(sessionId)) {
    return res.status(400).json({ success: false, error: "session_id must be 8-128 characters [A-Za-z0-9_-]" });
  }
  const { job_id: _j, job_title: _t, handoff_review_id: askedReview, handoff: _h, interview_handoff: _ih, previous_results: _pr, ...upstreamBody } = req.body;
  const on = handoffEnabled();
  // Flag off: the old flow, but a browser that asked for a review is told it will not be used (nothing is added for other requests).
  if (!on && askedReview !== undefined && askedReview !== null) exposeHandoffStatus(res);
  let reviewId = null;
  if (on && askedReview !== undefined && askedReview !== null) {
    if (typeof askedReview !== "string" || !isUuid(askedReview)) {
      return send(res, failure(400, "invalid_request", "handoff_review_id must be a uuid"));
    }
    reviewId = askedReview.toLowerCase();
  }
  const userId = req.user.id;
  const jobId = typeof req.body.job_id === "string" && UUID.test(req.body.job_id) ? req.body.job_id.toLowerCase() : null;
  const claim = await deps.sessions.claimSession(pool, {
    sessionId, userId, jobId,
    track: String(req.body.track || "").slice(0, 64) || null,
    level: String(req.body.level || "").slice(0, 32) || null,
    jobTitle: typeof req.body.job_title === "string" ? req.body.job_title.trim().slice(0, 200) || null : null,
    ...(on ? { handoff: { on, reviewId } } : {}),
  });
  const error = CLAIM_ERRORS[claim.status];
  if (error) return res.status(error[0]).json({ success: false, error: error[1], code: error[2] });
  if (claim.status === "mismatch") return send(res, retryMismatch());
  if (claim.status === "revoked") return send(res, consentRevoked());

  const refundable = claim.status === "new";
  const refund = () => (refundable ? sessions.quietly(req.log, "quota refund", () => deps.sessions.refundSession(pool, sessionId, userId)) : undefined);
  const refuse = async (result) => { await refund(); return send(res, result); };
  let kind = claim.kind ?? null;
  let handoff = null;

  if (on && reviewId) {
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const ctx = { requestId: req.id, log: req.log };
    let checked;
    try {
      checked = await checkHandoff({ userId, reviewId, jobId, ctx, signal: controller.signal, deps: { ...deps, currentJobJd: (id, signal) => deps.currentJobJd(id, signal, ctx) } });
    } catch (thrown) { await refund(); throw thrown; }
    if (checked.aborted || controller.signal.aborted) return refund();
    if (checked.failure) return refuse(checked.failure);
    let lock;
    try {
      lock = checked.ok
        ? await deps.handoffStore.lockKind(pool, { sessionId, userId, kind: "focus", reviewId, documentId: checked.ok.documentId, consents: checked.ok.consents })
        : kind === "focus" ? null : await deps.handoffStore.lockKind(pool, { sessionId, userId, kind: "none", reviewId });
    } catch (thrown) { await refund(); throw thrown; } // no AI call was made: the slot goes back, the error is the usual 500
    if (!lock) return refuse(checkUnavailable()); // a focus session whose check cannot be made is never downgraded
    if (lock.status === "revoked") return refuse(consentRevoked());
    if (lock.status !== "ok") return refuse(retryMismatch());
    kind = lock.kind;
    if (checked.ok) handoff = checked.ok.handoff;
    else exposeHandoffStatus(res);
    req.log?.info({ event: "interview_handoff", kind, outcome: checked.ok ? "ok" : "unavailable" });
  }

  // Only ours (from this service's database) ever reaches ai-service; a CV-review session already has its focus.
  let previousResults = null;
  if (!handoff) {
    try { previousResults = await deps.previousResults(pool, sessionId, userId); } catch (thrown) {
      req.log?.warn({ event: "previous_results_failed", error: thrown?.message });
    }
  }
  req.body = { ...upstreamBody, ...(handoff ? { handoff } : {}), ...(previousResults ? { previous_results: previousResults } : {}) };
  const response = await forward(req, res, "ai", "/api/start");
  // Rejected start (bad track, AI 422 invalid_handoff, ai-service down...): give the slot back, only if THIS request charged it.
  if (!response?.ok) {
    if (on) req.log?.warn({ event: "interview_start_failed", status: response?.status, kind });
    await refund();
  }
}

module.exports = { startInterview, handoffEnabled };
