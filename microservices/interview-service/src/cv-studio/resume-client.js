// Internal calls to resume-service (consent, documents, saved reviews). 5 s timeout; a call that cannot be completed
// is "unavailable", and callers treat unavailable consent as NO consent (no AI call, nothing returned).
const { failure, consentRequired, consentUnavailable } = require("./failure");

class ResumeUnavailable extends Error {}

const timeoutMs = () => Number(process.env.RESUME_SERVICE_TIMEOUT_MS || 5000);

// ctx = { requestId, log } of the browser request: the id is forwarded, failures are logged (a label and a status only).
async function call(method, path, { query, body, ctx, what } = {}) {
  const base = process.env.RESUME_SERVICE_URL;
  if (!base) throw new ResumeUnavailable("RESUME_SERVICE_URL is not set");
  const qs = query ? `?${new URLSearchParams(query)}` : "";
  const headers = { "X-Internal-Service-Token": process.env.INTERNAL_SERVICE_TOKEN || "" };
  if (body) headers["Content-Type"] = "application/json";
  if (ctx?.requestId) headers["X-Request-ID"] = ctx.requestId;
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}/api/resumes/internal/studio${path}${qs}`, {
      method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs()),
    });
    const json = await response.json().catch(() => null);
    return { status: response.status, json };
  } catch (error) {
    ctx?.log?.warn({ upstream: "resume-service", call: what, reason: error.name }, "cv studio resume-service call failed");
    throw new ResumeUnavailable(error.name);
  }
}

// Logged without ids or content: which call and which status.
const unexpected = (ctx, what, status) => {
  ctx?.log?.warn({ upstream: "resume-service", call: what, status }, "cv studio resume-service answered unexpectedly");
  return new ResumeUnavailable(`status ${status}`);
};

/** true / false; throws ResumeUnavailable when it cannot be told. */
async function getConsent(userId, ctx) {
  const { status, json } = await call("GET", `/consents/${encodeURIComponent(userId)}`, { ctx, what: "consent" });
  if (status !== 200 || typeof json?.data?.cv_studio?.granted !== "boolean") throw unexpected(ctx, "consent", status);
  return json.data.cv_studio.granted;
}

/** Both consent purposes { cv_studio, interview_handoff }, each { granted, notice_version, granted_at }. Throws ResumeUnavailable. */
async function getConsents(userId, ctx) {
  const { status, json } = await call("GET", `/consents/${encodeURIComponent(userId)}`, { ctx, what: "consents" });
  const data = json?.data;
  if (status !== 200 || typeof data?.cv_studio?.granted !== "boolean" || typeof data?.interview_handoff?.granted !== "boolean") throw unexpected(ctx, "consents", status);
  return data;
}

/** The handoff facts of a saved review of this user (only the interview_handoff subtree of its result). Resolves { review } | { notFound: true };
 * throws ResumeUnavailable. */
async function getHandoffReview(reviewId, userId, ctx) {
  const { status, json } = await call("GET", `/reviews/${encodeURIComponent(reviewId)}/handoff`, { query: { user_id: userId }, ctx, what: "handoff-review" });
  if (status === 404) return { notFound: true };
  if (status !== 200 || !json?.data) throw unexpected(ctx, "handoff-review", status);
  return { review: json.data };
}

/**
 * Loads the user's document for an AI call and checks consent (resume-service answers 403 without it) and the
 * revision the browser saw. Resolves { document } or { failure: {status, body} }; never throws.
 */
async function loadDocument(userId, documentId, revision, ctx) {
  let reply;
  try {
    reply = await call("GET", `/documents/${encodeURIComponent(documentId)}`, { query: { user_id: userId }, ctx, what: "document" });
  } catch {
    return { failure: consentUnavailable() };
  }
  if (reply.status === 404) return { failure: failure(404, "document_not_found", "Document not found") };
  if (reply.status === 403) return { failure: consentRequired() };
  const document = reply.json?.data;
  if (reply.status !== 200 || !document) {
    unexpected(ctx, "document", reply.status);
    return { failure: consentUnavailable() };
  }
  if (document.revision !== revision) {
    return { failure: failure(409, "document_revision_conflict", "The document changed; reload it", { current_revision: document.revision }) };
  }
  return { document };
}

/** The saved review for this exact cache key, or null. Throws ResumeUnavailable on errors. */
async function findReview(key, ctx) {
  const { status, json } = await call("GET", "/reviews", { query: key, ctx, what: "review-lookup" });
  if (status === 404) return null;
  if (status !== 200 || !json?.data) throw unexpected(ctx, "review-lookup", status);
  return json.data;
}

/** Newest review for a JD (query: user_id, document_id, job_id | jd_hash, ui_language?). Resolves { data } | { failure } (404 codes
 * relayed); throws ResumeUnavailable on network errors and unexpected statuses. */
async function findLatestReview(query, ctx) {
  const { status, json } = await call("GET", "/reviews/latest", { query, ctx, what: "review-latest" });
  if (status === 404 && ["document_not_found", "review_not_found"].includes(json?.code)) return { failure: failure(404, json.code, json.code === "document_not_found" ? "Document not found" : "No review yet") };
  if (status !== 200 || !json?.data) throw unexpected(ctx, "review-latest", status);
  return { data: json.data };
}

/** PUT the review. Resolves { status, json } for any HTTP answer; throws ResumeUnavailable on network / timeout. */
const saveReview = (payload, ctx) => call("PUT", "/reviews", { body: payload, ctx, what: "review-save" });

module.exports = { ResumeUnavailable, getConsent, getConsents, getHandoffReview, loadDocument, findReview, findLatestReview, saveReview };
