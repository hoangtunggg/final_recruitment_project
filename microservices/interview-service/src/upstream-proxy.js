// Forward one browser request to ai-service or voice-service with the internal token added server side.
// The browser never sees AI_SERVICE_INTERNAL_TOKEN / VOICE_SERVICE_INTERNAL_TOKEN. Bodies and responses are streamed
// so SSE turns (text/event-stream) and TTS audio reach the client as they are produced.
const { Readable } = require("node:stream");

// Stateless endpoints the interview page needs; everything else is 404 so this service is not an open relay.
// NEVER add start / next-turn / finalize here: they have explicit routes with quota + ownership checks (server.js).
const ROUTES = {
  ai: {
    "GET stt/phrases": "/api/stt/phrases",
    "POST cv/parse": "/api/cv/parse",
    "POST jd/parse": "/api/jd/parse",
    "POST track/detect": "/api/track/detect", // JD / CV summary -> interview track (one LLM call, counted as a helper call)
    // CV Studio: capabilities is free metadata. parse / review / rewrite / generate and jd/skills are NEVER listed:
    // they have explicit routes (cv-studio/) that check consent, quota and ownership first.
    "GET resume/capabilities": "/api/resume/capabilities",
  },
  voice: {
    "GET health": "/api/health",
    "POST transcribe": "/api/voice/transcribe",
    "POST speak": "/api/voice/speak",
    "POST session-summary": "/api/voice/session-summary",
  },
};

const UPSTREAMS = {
  ai: { url: () => process.env.AI_SERVICE_URL, token: () => process.env.AI_SERVICE_INTERNAL_TOKEN },
  voice: { url: () => process.env.VOICE_SERVICE_URL, token: () => process.env.VOICE_SERVICE_INTERNAL_TOKEN },
};

const TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS || 120000); // a full LLM turn or a Blaze STT call + retry

function resolveRoute(target, method, path) {
  const routes = ROUTES[target];
  return routes ? routes[`${method} ${path}`] || null : null;
}

// JSON bodies were already parsed by the service kit (express.json); multipart is still an unread stream.
function requestBody(req) {
  if (req.method === "GET") return {};
  if (req.is("application/json")) return { body: JSON.stringify(req.body ?? {}), contentType: "application/json" };
  const length = req.headers["content-length"];
  return { body: Readable.toWeb(req), contentType: req.headers["content-type"], length, duplex: "half" };
}

const NOT_SENT_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"]);

/**
 * Streams the upstream answer to the browser (SSE turns, audio). Options:
 * - buffer: read the whole body first and then send it, so the caller can use it (finalize: the report is saved).
 * - abortOnClose: cancel the upstream call when the browser leaves. Defaults to !buffer: a streamed turn stops, but
 *   a buffered finalize keeps running so the report still reaches the history.
 * - maxResponseBytes: with buffer, stop reading past this size (counted while reading), abort the upstream call and
 *   answer 502 upstream_response_too_large. Default: unlimited.
 * - send: with buffer, false = do NOT write the upstream answer to the browser; the caller inspects it (consent
 *   re-check) and replies itself. Transport errors are still answered here (check res.headersSent).
 * - onNotSent: awaited (before the 502 is sent) when the request provably never reached the upstream (connection
 *   refused / DNS), so the caller can give back what it charged.
 * Resolves with { ok, status } (plus `text` when buffered), or { ok: false, notSent } after answering a transport error.
 */
async function forward(req, res, target, upstreamPath, options = {}) {
  const { buffer = false, abortOnClose = !buffer, maxResponseBytes = Infinity, send = true, onNotSent } = options;
  const upstream = UPSTREAMS[target];
  const base = upstream.url();
  if (!base) { // nothing can have been sent: let the caller give back what it charged
    await onNotSent?.();
    res.status(503).json({ success: false, error: `${target}-service is not configured` });
    return { ok: false, status: 503, notSent: true };
  }
  const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
  const { body, contentType, length, duplex } = requestBody(req);
  const headers = { "X-Internal-Token": upstream.token() || "", "X-Request-ID": req.id };
  if (contentType) headers["Content-Type"] = contentType;
  if (length) headers["Content-Length"] = length;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  controller.signal.addEventListener("abort", () => clearTimeout(timer)); // no timer left behind after an abort
  // Tab closed: stop the LLM / Blaze call instead of paying for it.
  if (abortOnClose) res.on("close", () => controller.abort());
  let response;
  try {
    response = await fetch(`${base.replace(/\/$/, "")}${upstreamPath}${query}`, {
      method: req.method, headers, body, duplex, signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    if (res.headersSent || res.writableEnded) return;
    const timedOut = error.name === "AbortError";
    req.log?.warn({ err: error, target }, "upstream call failed");
    const notSent = !timedOut && NOT_SENT_CODES.has(error.cause?.code || error.code);
    if (notSent) await onNotSent?.();
    res.status(timedOut ? 504 : 502).json({
      success: false, error: timedOut ? `${target}-service timed out` : `${target}-service unreachable`,
    });
    return { ok: false, status: timedOut ? 504 : 502, notSent };
  }
  // 401/403 from an AI service means OUR internal token is missing or wrong, not that the user's login expired:
  // passing it through would make the web app log the candidate out.
  if (response.status === 401 || response.status === 403) {
    clearTimeout(timer);
    await response.body?.cancel().catch(() => {});
    req.log?.error({ target, status: response.status }, "AI service rejected the internal token");
    res.status(502).json({ success: false, error: `${target}-service rejected the gateway credentials`, code: "upstream_misconfigured" });
    return { ok: false, status: 502 };
  }
  if (buffer && !send) {
    const held = await readBuffered(req, res, response, target, timer, controller, maxResponseBytes);
    return held || { ok: false, status: res.statusCode };
  }
  res.status(response.status);
  for (const name of ["content-type", "cache-control"]) {
    const value = response.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  if (buffer) return sendBuffered(req, res, response, target, timer, controller, maxResponseBytes);
  if ((response.headers.get("content-type") || "").startsWith("text/event-stream")) {
    res.setHeader("X-Accel-Buffering", "no"); // NGINX gateway must not hold SSE chunks
  }
  if (!response.body) { clearTimeout(timer); return res.end(); }
  const stream = Readable.fromWeb(response.body);
  stream.on("error", () => res.destroy());
  stream.on("end", () => clearTimeout(timer));
  stream.pipe(res);
  return response;
}

class TooLarge extends Error {}

// Reads the body, counting bytes while reading (not after): a body past `limit` aborts the upstream call at once.
async function readLimited(response, limit, controller) {
  const declared = Number(response.headers.get("content-length"));
  if (declared > limit) { controller.abort(); throw new TooLarge(); }
  if (limit === Infinity) return response.text();
  const chunks = [];
  let total = 0;
  const reader = response.body ? response.body.getReader() : null;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { controller.abort(); reader.cancel().catch(() => {}); throw new TooLarge(); }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

// Reads the buffered body. On failure answers 504 / 502 / 502 upstream_response_too_large itself and returns null.
async function readBuffered(req, res, response, target, timer, controller, limit) {
  try {
    return { ok: response.ok, status: response.status, text: await readLimited(response, limit, controller) };
  } catch (error) {
    req.log?.warn({ err: error, target }, "upstream body read failed");
    if (res.headersSent || res.writableEnded) return null;
    res.removeHeader("content-type");
    if (error instanceof TooLarge) {
      res.status(502).json({ success: false, error: `${target}-service answer is too large`, code: "upstream_response_too_large" });
    } else {
      const timedOut = error.name === "AbortError";
      res.status(timedOut ? 504 : 502).json({
        success: false, error: timedOut ? `${target}-service timed out` : `${target}-service unreachable`,
      });
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// Buffered variant of the tail of forward(): a timeout / cut while reading the body is still a clean 504 / 502.
async function sendBuffered(req, res, response, target, timer, controller, limit) {
  const result = await readBuffered(req, res, response, target, timer, controller, limit);
  if (!result) return { ok: false, status: res.statusCode };
  // The browser may be gone by now; the caller still gets the body so the report reaches the history.
  if (!res.writableEnded && !res.destroyed) {
    if (!res.getHeader("content-type")) res.type("application/json"); // ai-service answers JSON; never default to html
    res.send(result.text);
  }
  return result;
}

module.exports = { ROUTES, UPSTREAMS, resolveRoute, forward, readLimited, TooLarge };
