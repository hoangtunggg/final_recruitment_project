// forward(..., { buffer: true }) against a real local HTTP server standing in for ai-service.
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const express = require("express");
const { forward } = require("../src/upstream-proxy");

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const close = (server) => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });

// Gateway under test: POST /finalize forwards buffered and records what forward() resolved with.
async function withGateway(upstreamHandler, run) {
  const upstream = http.createServer(upstreamHandler);
  const upstreamPort = await listen(upstream);
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${upstreamPort}`;
  process.env.AI_SERVICE_INTERNAL_TOKEN = "secret";
  const seen = {};
  const app = express();
  app.use(express.json());
  app.post("/finalize", async (req, res) => {
    seen.result = await forward(req, res, "ai", "/api/finalize", { buffer: true });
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

const REPORT = '{"overall":{"score":8}}';

test("buffered forward relays status, body and token, and resolves with the text", async () => {
  let received;
  await withGateway(
    (req, res) => {
      let raw = "";
      req.on("data", (chunk) => { raw += chunk; });
      req.on("end", () => {
        received = { token: req.headers["x-internal-token"], body: JSON.parse(raw) };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(REPORT);
      });
    },
    async (url, seen) => {
      const response = await post(url, { session_id: "abc" });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("content-type"), /application\/json/);
      assert.equal(await response.text(), REPORT);
      assert.deepEqual(seen.result, { ok: true, status: 200, text: REPORT });
      assert.deepEqual(received, { token: "secret", body: { session_id: "abc" } });
    }
  );
});

test("buffered forward passes an upstream error through and reports ok=false", async () => {
  await withGateway(
    (req, res) => {
      req.resume();
      res.writeHead(422, { "Content-Type": "application/json" });
      res.end('{"error":"invalid_request"}');
    },
    async (url, seen) => {
      const response = await post(url, {});
      assert.equal(response.status, 422);
      assert.equal(await response.text(), '{"error":"invalid_request"}');
      assert.equal(seen.result.ok, false);
      assert.equal(seen.result.status, 422);
    }
  );
});

test("buffered forward turns an upstream 401 into a gateway 502 (the user's login is not at fault)", async () => {
  await withGateway(
    (req, res) => {
      req.resume();
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end('{"error":"unauthorized"}');
    },
    async (url, seen) => {
      const response = await post(url, {});
      assert.equal(response.status, 502);
      assert.equal((await response.json()).code, "upstream_misconfigured");
      assert.equal(seen.result.ok, false);
    }
  );
});

test("buffered forward keeps the upstream call when the browser leaves, so the report can still be saved", async () => {
  let finishUpstream;
  await withGateway(
    (req, res) => {
      req.resume();
      finishUpstream = () => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(REPORT); };
    },
    async (url, seen) => {
      const leave = new AbortController();
      const pending = post(url, { session_id: "abc" }, leave.signal).catch(() => "aborted");
      while (!finishUpstream) await new Promise((resolve) => setTimeout(resolve, 10));
      leave.abort(); // tab closed while the report is being written
      assert.equal(await pending, "aborted");
      await new Promise((resolve) => setTimeout(resolve, 50));
      finishUpstream();
      while (!seen.result) await new Promise((resolve) => setTimeout(resolve, 10));
      assert.deepEqual(seen.result, { ok: true, status: 200, text: REPORT });
    }
  );
});
