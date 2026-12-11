// Shared by the forward() tests: a real local upstream plus a one-route gateway that calls forward().
const http = require("node:http");
const express = require("express");
const { forward } = require("../src/upstream-proxy");

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });

// Gateway under test: POST /finalize forwards buffered and records what forward() resolved with.
async function withGateway(upstreamHandler, run, options = { buffer: true }) {
  const upstream = http.createServer(upstreamHandler);
  const upstreamPort = await listen(upstream);
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${upstreamPort}`;
  process.env.AI_SERVICE_INTERNAL_TOKEN = "secret";
  const seen = {};
  const app = express();
  app.use(express.json());
  app.post("/finalize", async (req, res) => {
    seen.result = await forward(req, res, "ai", "/api/finalize", options);
  });
  const gateway = http.createServer(app);
  const port = await listen(gateway);
  try {
    await run(`http://127.0.0.1:${port}/finalize`, seen);
  } finally {
    await close(gateway);
    await close(upstream);
  }
}

const post = (url, body, signal) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check, ms = 2000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not reached");
    await wait(10);
  }
}

module.exports = { withGateway, post, wait, until, listen, close };
