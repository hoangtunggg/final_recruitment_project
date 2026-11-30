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

/**
 * Streams the upstream answer to the browser (SSE turns, audio). With { buffer: true } the whole body is read first
 * and then sent, so the caller can use it (finalize: the report is saved) and the stream is not consumed twice.
 * Resolves with { ok, status } (plus `text` when buffered), or undefined when the upstream was not reachable.
 */
async function forward(req, res, target, upstreamPath, { buffer = false } = {}) {
  const upstream = UPSTREAMS[target];
  const base = upstream.url();
  if (!base) return res.status(503).json({ success: false, error: `${target}-service is not configured` });
  const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
  const { body, contentType, length, duplex } = requestBody(req);
  const headers = { "X-Internal-Token": upstream.token() || "", "X-Request-ID": req.id };
  if (contentType) headers["Content-Type"] = contentType;
  if (length) headers["Content-Length"] = length;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  // Tab closed: stop the LLM / Blaze call instead of paying for it. Not when buffered (finalize): the report is saved
  // to the history even if the candidate left during the 10-40 s of report generation (the timeout still applies).
  if (!buffer) res.on("close", () => controller.abort());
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
    return res.status(timedOut ? 504 : 502).json({
      success: false, error: timedOut ? `${target}-service timed out` : `${target}-service unreachable`,
    });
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
  res.status(response.status);
  for (const name of ["content-type", "cache-control"]) {
    const value = response.headers.get(name);
    if (value) res.setHeader(name, value);
  }
  if (buffer) return sendBuffered(req, res, response, target, timer);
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

// Buffered variant of the tail of forward(): a timeout / cut while reading the body is still a clean 504 / 502.
async function sendBuffered(req, res, response, target, timer) {
  let text;
  try {
    text = await response.text();
  } catch (error) {
    req.log?.warn({ err: error, target }, "upstream body read failed");
    if (res.headersSent || res.writableEnded) return;
    const timedOut = error.name === "AbortError";
    res.removeHeader("content-type");
    res.status(timedOut ? 504 : 502).json({
      success: false, error: timedOut ? `${target}-service timed out` : `${target}-service unreachable`,
    });
    return;
  } finally {
    clearTimeout(timer);
  }
  // The browser may be gone by now; the caller still gets the body so the report reaches the history.
  if (!res.writableEnded && !res.destroyed) {
    if (!res.getHeader("content-type")) res.type("application/json"); // ai-service answers JSON; never default to html
    res.send(text);
  }
  return { ok: response.ok, status: response.status, text };
}

module.exports = { ROUTES, resolveRoute, forward };
