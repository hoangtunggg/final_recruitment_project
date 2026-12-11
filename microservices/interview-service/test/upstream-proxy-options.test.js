// forward() option matrix: buffer / abortOnClose / maxResponseBytes / send, against a real local upstream.
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const express = require("express");
const { forward } = require("../src/upstream-proxy");
const { withGateway, post, until, listen, close } = require("../test-support/gateway-fixture");

test("default (stream) forward still aborts the upstream call when the browser leaves", async () => {
  const state = {};
  await withGateway(
    (req, res) => {
      req.resume();
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("data: 1\n\n");
      res.on("close", () => { state.upstreamClosed = true; });
    },
    async (url) => {
      const leave = new AbortController();
      const response = await post(url, {}, leave.signal);
      await response.body.getReader().read();
      leave.abort();
      await until(() => state.upstreamClosed);
    },
    {}
  );
});

test("buffer:true without limits relays a body larger than 512 KiB", async () => {
  const big = JSON.stringify({ pad: "x".repeat(700 * 1024) });
  await withGateway(
    (req, res) => { req.resume(); res.writeHead(200, { "Content-Type": "application/json" }); res.end(big); },
    async (url, seen) => {
      const response = await post(url, {});
      assert.equal((await response.text()).length, big.length);
      assert.equal(seen.result.ok, true);
    }
  );
});

const PARSE_OPTIONS = { buffer: true, abortOnClose: true, maxResponseBytes: 524288 };

test("buffer + abortOnClose cancels the upstream call when the browser leaves", async () => {
  const state = {};
  await withGateway(
    (req, res) => { req.resume(); state.open = true; res.on("close", () => { state.upstreamClosed = !res.writableEnded; }); },
    async (url) => {
      const leave = new AbortController();
      const pending = post(url, {}, leave.signal).catch(() => "aborted");
      await until(() => state.open);
      leave.abort();
      assert.equal(await pending, "aborted");
      await until(() => state.upstreamClosed);
    },
    PARSE_OPTIONS
  );
});

test("maxResponseBytes: a declared oversize body is refused with 502 upstream_response_too_large", async () => {
  await withGateway(
    (req, res) => { req.resume(); res.writeHead(200, { "Content-Type": "application/json" }); res.end("x".repeat(524289)); },
    async (url, seen) => {
      const response = await post(url, {});
      assert.equal(response.status, 502);
      assert.equal((await response.json()).code, "upstream_response_too_large");
      assert.equal(seen.result.ok, false);
    },
    PARSE_OPTIONS
  );
});

test("maxResponseBytes counts while reading: an endless chunked body is cut and the upstream aborted", async () => {
  const state = {};
  await withGateway(
    (req, res) => {
      req.resume();
      res.writeHead(200, { "Content-Type": "application/json" }); // no content-length
      const timer = setInterval(() => res.write("y".repeat(64 * 1024)), 5);
      res.on("close", () => { clearInterval(timer); state.upstreamClosed = true; });
    },
    async (url) => {
      const response = await post(url, {});
      assert.equal(response.status, 502);
      assert.equal((await response.json()).code, "upstream_response_too_large");
      await until(() => state.upstreamClosed);
    },
    PARSE_OPTIONS
  );
});

test("a body exactly at the limit is accepted", async () => {
  await withGateway(
    (req, res) => { req.resume(); res.writeHead(200, { "Content-Type": "application/json" }); res.end("z".repeat(524288)); },
    async (url, seen) => {
      const response = await post(url, {});
      assert.equal(response.status, 200);
      assert.equal(seen.result.text.length, 524288);
    },
    PARSE_OPTIONS
  );
});

test("send:false holds the answer back: nothing is written to the browser, the caller gets the text", async () => {
  await withGateway(
    (req, res) => { req.resume(); res.writeHead(200, { "Content-Type": "application/json" }); res.end("{\"a\":1}"); },
    async (url, seen) => {
      const app = express();
      app.use(express.json());
      app.post("/", async (req, res) => {
        seen.held = await forward(req, res, "ai", "/api/resume/parse", { ...PARSE_OPTIONS, send: false });
        seen.headersSent = res.headersSent;
        res.json({ done: true });
      });
      const holder = http.createServer(app);
      const port = await listen(holder);
      try {
        const response = await fetch(`http://127.0.0.1:${port}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        assert.deepEqual(await response.json(), { done: true });
        assert.deepEqual(seen.held, { ok: true, status: 200, text: "{\"a\":1}" });
        assert.equal(seen.headersSent, false);
      } finally { await close(holder); }
    }
  );
});
