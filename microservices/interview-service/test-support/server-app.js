// The real interview-service router (server.js) mounted like in production, behind a hand-signed JWT, with fake ai-service.
// `pool` is a stub: tests using it must only hit routes that never touch the database.
const crypto = require("node:crypto");
const http = require("node:http");
const express = require("express");
const { registerIdentity, openIdentityFixture, closeIdentityFixture } = require("../../shared/test-support/identity-fixture");

process.env.JWT_SECRET = "y".repeat(40);
process.env.INTERNAL_SERVICE_TOKEN = "svc-token";
process.env.AI_SERVICE_INTERNAL_TOKEN = "ai-token";
process.env.UPSTREAM_TIMEOUT_MS = "400";

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(user = { id: "11111111-1111-4111-8111-111111111111", role: "jobseeker" }) {
  registerIdentity(user); // auth() checks the account with identity-service on every request
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ ...user, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${crypto.createHmac("sha256", process.env.JWT_SECRET).update(body).digest("base64url")}`;
}

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });

async function startServerApp({ pool = {}, flag = "false", deps } = {}) {
  await openIdentityFixture();
  const seen = [];
  const ai = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      seen.push({ method: req.method, url: req.url, requestId: req.headers["x-request-id"], body: Buffer.concat(chunks).toString() });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true }));
    });
  });
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${await listen(ai)}`;
  process.env.CV_STUDIO_ENABLED = flag;
  const { router } = require("../src/server");
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.id = req.get("x-request-id") || "req-test"; next(); });
  app.use("/api/interviews", router(pool, deps));
  const server = http.createServer(app);
  const base = `http://127.0.0.1:${await listen(server)}`;
  // `path` goes on the wire as given (fetch keeps %xx escapes), so the router sees the same encoded path as in production.
  const call = (method, path, body) => fetch(base + "/api/interviews" + path, {
    method, headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });
  return { call, seen, stop: async () => { await close(server); await close(ai); await closeIdentityFixture(); } };
}

module.exports = { startServerApp, token, openIdentityFixture, closeIdentityFixture };
