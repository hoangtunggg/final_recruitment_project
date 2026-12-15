// Test harness for settings-routes.js: hand-signed HS256 tokens and the real router mounted like in production (/api/users).
const crypto = require("node:crypto");
const http = require("node:http");
const express = require("express");
const { registerIdentity, openIdentityFixture, closeIdentityFixture } = require("../../shared/test-support/identity-fixture");

process.env.JWT_SECRET = "z".repeat(40);
process.env.INTERNAL_SERVICE_TOKEN = "svc-token";
const { settingsRouter } = require("../src/settings-routes");

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
function token(role) {
  registerIdentity({ id: "11111111-1111-4111-8111-111111111111", role }); // auth() checks the account with identity-service on every request
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ id: "11111111-1111-4111-8111-111111111111", role, exp: Math.floor(Date.now() / 1000) + 600 })}`;
  return `${body}.${crypto.createHmac("sha256", process.env.JWT_SECRET).update(body).digest("base64url")}`;
}

async function startApp(pool) {
  await openIdentityFixture();
  const app = express();
  app.use(express.json());
  app.use("/api/users", settingsRouter(pool));
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, { body, as = "admin", headers = {} } = {}) => fetch(`${base}/api/users${path}`, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { "content-type": "application/json", ...(as ? { authorization: `Bearer ${token(as)}` } : {}), ...headers },
  });
  return { base, call, stop: async () => { await new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }); await closeIdentityFixture(); } };
}

module.exports = { startApp, token };
