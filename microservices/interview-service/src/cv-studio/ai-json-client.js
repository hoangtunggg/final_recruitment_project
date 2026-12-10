// JSON calls to ai-service (review, rewrite, capabilities): internal token, timeout, abort when the browser leaves,
// answer capped at 512 KiB (counted while reading). Parse goes through forward() because its request is a stream.
const { UPSTREAMS, readLimited, TooLarge } = require("../upstream-proxy");
const { failure } = require("./failure");

const MAX_RESPONSE_BYTES = 524288;
const CAPABILITIES_TTL_MS = 60000;
const timeoutMs = () => Number(process.env.AI_JSON_TIMEOUT_MS || process.env.UPSTREAM_TIMEOUT_MS || 120000);

// Connect-time failures: nothing reached ai-service, so no work was done.
const NOT_SENT_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

/** Resolves { status, json } (json null when the body is not JSON) or { error: aborted|timeout|unreachable|too_large };
 * unreachable carries notSent: true when the request provably never reached ai-service. */
async function callAi(path, { method = "POST", body, signal, requestId } = {}) {
  const base = UPSTREAMS.ai.url();
  if (!base) return { error: "unreachable", notSent: true };
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, timeoutMs());
  signal?.addEventListener("abort", stop);
  try {
    const response = await fetch(`${base.replace(/\/$/, "")}${path}`, {
      method,
      headers: {
        "X-Internal-Token": UPSTREAMS.ai.token() || "", ...(requestId ? { "X-Request-ID": requestId } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await readLimited(response, MAX_RESPONSE_BYTES, controller);
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: response.status, json };
  } catch (error) {
    if (error instanceof TooLarge) return { error: "too_large" };
    if (signal?.aborted) return { error: "aborted" };
    if (error.name === "AbortError") return { error: "timeout" };
    return { error: "unreachable", notSent: NOT_SENT_CODES.has(error.cause?.code || error.code) };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

const isResumeBusy = (result) => result.status === 503 && result.json?.error === "resume_busy";

/** No work was done: 503 resume_busy, 404 (feature/flag disabled), or the request never reached ai-service. */
const isRefundable = (result) => isResumeBusy(result) || result.status === 404 || result.notSent === true;

async function refundIfBusy(usage, pool, userId, result, log) {
  if (!isRefundable(result)) return;
  try { await usage.refund(pool, userId); } catch (error) { log?.error({ err: error }, "cv studio quota refund failed"); }
}

const SNAKE = /^[a-z][a-z0-9_]{0,63}$/;

/** { status, body } for anything that is not a usable 2xx JSON answer; null when the browser already left. */
function aiFailure(result) {
  if (result.error === "aborted") return null;
  if (result.error === "timeout") return failure(504, "ai_timeout", "ai-service timed out");
  if (result.error === "unreachable") return failure(502, "ai_unreachable", "ai-service unreachable");
  if (result.error === "too_large") return failure(502, "upstream_response_too_large", "ai-service answer is too large");
  const { status, json } = result;
  const code = SNAKE.test(json?.error) ? json.error : null;
  const message = typeof json?.message === "string" ? json.message.slice(0, 300) : "ai-service could not process the request";
  if (status === 401 || status === 403) return failure(502, "upstream_misconfigured", "ai-service rejected the gateway credentials");
  if (status === 503) return failure(503, code || "ai_unavailable", message);
  if (status >= 400 && status < 500) return failure(status, code || "ai_rejected", message, json?.details);
  if (status >= 200 && status < 300 && json) return null;
  return failure(502, status < 300 ? "ai_bad_response" : "ai_error", "ai-service returned an unexpected answer");
}

let capabilities = { version: null, at: 0 };
const resetCapabilitiesCache = () => { capabilities = { version: null, at: 0 }; };

/** review_version from GET /api/resume/capabilities, cached 60 s. Resolves { version } or { failure }. */
async function getReviewVersion(signal, requestId) {
  if (capabilities.version && Date.now() - capabilities.at < CAPABILITIES_TTL_MS) return { version: capabilities.version };
  const result = await callAi("/api/resume/capabilities", { method: "GET", signal, requestId });
  if (result.error === "aborted") return { aborted: true };
  if (result.error || result.status !== 200) return { failure: aiFailure(result.error ? result : { ...result, status: 503 }) };
  const version = result.json?.review_version;
  if (typeof version !== "string" || !version) {
    return { failure: failure(503, "contract_version_mismatch", "ai-service did not report a review version") };
  }
  capabilities = { version, at: Date.now() };
  return { version };
}

module.exports = { callAi, aiFailure, isResumeBusy, isRefundable, refundIfBusy, getReviewVersion, resetCapabilitiesCache, MAX_RESPONSE_BYTES };
