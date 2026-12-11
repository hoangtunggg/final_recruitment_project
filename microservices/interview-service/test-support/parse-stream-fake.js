// A fake ai-service for /api/resume/parse that records the body AS IT ARRIVES (the shared harness fake reads the whole
// body first, so it cannot show streaming or a cancelled call). Point the proxy at it with process.env.AI_SERVICE_URL.
const http = require("node:http");
const crypto = require("node:crypto");

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");

// answer: { status, body } to reply when the body is complete, or "hold" to keep the request open until the client leaves.
async function startParseFake({ answer = { status: 200, body: { ok: true } }, delayMs = 0 } = {}) {
  const seen = { requests: 0, bytes: 0, firstByteAt: null, closedAt: null, body: null, headers: null, startedAt: null };
  const waiters = [];
  const server = http.createServer((req, res) => {
    seen.requests += 1;
    seen.startedAt = Date.now();
    seen.headers = req.headers;
    const chunks = [];
    req.on("data", (chunk) => {
      seen.bytes += chunk.length;
      chunks.push(chunk);
      if (seen.firstByteAt === null) seen.firstByteAt = Date.now();
      waiters.splice(0).forEach((w) => w());
    });
    res.on("close", () => { if (!res.writableEnded) { seen.closedAt = Date.now(); waiters.splice(0).forEach((w) => w()); } });
    req.on("end", () => {
      seen.body = Buffer.concat(chunks);
      if (answer === "hold") return;
      setTimeout(() => {
        res.writeHead(answer.status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(answer.body));
      }, delayMs);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  // Resolves true when check() holds, false after capMs.
  const until = (check, capMs) => new Promise((resolve) => {
    if (check()) return resolve(true);
    const timer = setTimeout(() => resolve(check()), capMs);
    waiters.push(function again() { if (check()) { clearTimeout(timer); resolve(true); } else waiters.push(again); });
  });
  return {
    seen, until, url: `http://127.0.0.1:${server.address().port}`,
    stop: () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); }),
  };
}

// Multipart body = head + file + tail, built by hand so the test controls the bytes and the Content-Length.
function multipart(file, name = "cv.pdf", type = "application/pdf") {
  const boundary = "----cvstudio-test-boundary";
  const head = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: ${type}\r\n\r\n`);
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { boundary, head, file, tail, length: head.length + file.length + tail.length };
}

// Deterministic pseudo-random bytes (same on every run, not compressible by accident).
function bytes(size) {
  const out = Buffer.alloc(size);
  let x = 0x9e3779b9;
  for (let i = 0; i < size; i += 1) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; out[i] = x >>> 24; }
  return out;
}

module.exports = { startParseFake, multipart, bytes, sha256 };
