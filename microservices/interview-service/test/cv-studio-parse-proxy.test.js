// POST /cv-studio/parse as a proxy (phase 11, local OCR): a 5 MB upload streams through, a browser that leaves cancels the
// ai-service call, and the OCR failure reasons reach the browser without any CV content. No production code is OCR-aware.
const test = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const { startHarness } = require("../test-support/cv-studio-harness");
const { startParseFake, multipart, bytes, sha256 } = require("../test-support/parse-stream-fake");

// A long upstream timeout (the harness sets 400 ms) so only the browser leaving can end the held ai-service call.
// upstream-proxy is required lazily inside startHarness(), and node --test runs each file in its own process.
process.env.UPSTREAM_TIMEOUT_MS = "10000";

async function withHarness(run) {
  const h = await startHarness();
  const realAi = process.env.AI_SERVICE_URL;
  h.useRealAi = () => { process.env.AI_SERVICE_URL = realAi; };
  try { await run(h); } finally { process.env.AI_SERVICE_URL = realAi; await h.stop(); }
}
const consentCalls = (h) => h.state.calls.resume.filter((c) => c.path.includes("/consents/"));

// Sends `parts` in order to POST /parse; the callback between parts lets a test wait. Resolves { status, json } or rejects on abort.
function rawPost(h, form, { onReq, chunked = false } = {}) {
  const headers = { "Content-Type": `multipart/form-data; boundary=${form.boundary}` };
  if (!chunked) headers["Content-Length"] = form.length; // without it node sends Transfer-Encoding: chunked
  const options = { method: "POST", headers };
  return new Promise((resolve, reject) => {
    const req = http.request(`${h.base}/parse`, options, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString()) }));
    });
    req.on("error", reject);
    onReq(req);
  });
}

test("a 5 MiB upload streams through: ai-service sees bytes before the browser has sent them all, and the exact file", async () => {
  await withHarness(async (h) => {
    const fake = await startParseFake({ answer: { status: 200, body: { contract_version: "1.0", resume: {}, warnings: [] } } });
    try {
    process.env.AI_SERVICE_URL = fake.url;
    const file = bytes(5 * 1024 * 1024);
    const form = multipart(file);
    let seenEarly = null;
    const reply = await rawPost(h, form, {
      onReq: async (req) => {
        const MIB = 1024 * 1024;
        req.write(Buffer.concat([form.head, file.subarray(0, MIB)]));
        seenEarly = await fake.until(() => fake.seen.bytes > 0, 2000); // only possible when interview-service does not buffer
        req.write(file.subarray(MIB));
        req.end(form.tail);
      },
    });
    assert.equal(seenEarly, true, "ai-service got no body byte while the browser was still sending");
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.json, { success: true, data: { contract_version: "1.0", resume: {}, warnings: [] } });
    const body = fake.seen.body;
    assert.equal(body.length, form.length);
    assert.equal(sha256(body.subarray(form.head.length, body.length - form.tail.length)), sha256(file));
    assert.equal(fake.seen.headers["content-type"], `multipart/form-data; boundary=${form.boundary}`);
    assert.equal(fake.seen.headers["content-length"], String(form.length));
    assert.equal(fake.seen.headers["x-internal-token"], "ai-token");
    } finally { await fake.stop(); }
  });
});

test("a chunked upload (no Content-Length) streams through byte-exact", async () => {
  await withHarness(async (h) => {
    const fake = await startParseFake({ answer: { status: 200, body: { contract_version: "1.0", resume: {}, warnings: [] } } });
    try {
      process.env.AI_SERVICE_URL = fake.url;
      const file = bytes(2 * 1024 * 1024);
      const form = multipart(file);
      let seenEarly = null;
      const reply = await rawPost(h, form, {
        chunked: true,
        onReq: async (req) => {
          req.write(Buffer.concat([form.head, file.subarray(0, 512 * 1024)]));
          seenEarly = await fake.until(() => fake.seen.bytes > 0, 2000);
          req.write(file.subarray(512 * 1024));
          req.end(form.tail);
        },
      });
      assert.equal(seenEarly, true, "ai-service got no body byte while the browser was still sending");
      assert.equal(reply.status, 200);
      assert.equal(fake.seen.body.length, form.length);
      assert.equal(sha256(fake.seen.body.subarray(form.head.length, form.length - form.tail.length)), sha256(file));
      assert.equal(fake.seen.headers["content-type"], `multipart/form-data; boundary=${form.boundary}`);
      assert.ok(/chunked/.test(fake.seen.headers["transfer-encoding"] || ""), JSON.stringify(fake.seen.headers));
    } finally { await fake.stop(); }
  });
});

test("the browser leaving cancels the ai-service call; no re-check, no answer, no error log, quota stays taken, next request works", async () => {
  await withHarness(async (h) => {
    const fake = await startParseFake({ answer: "hold" });
    try {
    process.env.AI_SERVICE_URL = fake.url;
    const form = multipart(bytes(64 * 1024));
    let browserSaw = "nothing";
    const sent = new Promise((resolve) => {
      rawPost(h, form, {
        onReq: (req) => {
          req.on("response", () => { browserSaw = "response"; });
          req.write(form.head); req.write(form.file); req.write(form.tail); req.end();
          setTimeout(() => { req.destroy(); resolve(); }, 300);
        },
      }).catch(() => {});
    });
    await sent;
    // The upstream timeout is 10 s here, so a close within 1 s of the 300 ms abort can only come from the abort being forwarded.
    assert.equal(await fake.until(() => fake.seen.closedAt !== null, 1000), true, "the upstream request stayed open");
    assert.ok(fake.seen.closedAt - fake.seen.startedAt < 1500);
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(browserSaw, "nothing");
    assert.equal(consentCalls(h).length, 1, "no consent re-check after the browser left");
    assert.equal(h.usage.used, 1);
    assert.equal(h.usage.refunds, 0);
    assert.ok(!h.state.logs.some((line) => /\berror\b/i.test(line) && !/upstream call failed/.test(line)), h.state.logs.join("\n"));
    } finally { await fake.stop(); }
    h.useRealAi();
    assert.equal((await h.upload()).status, 200, "the next request works");
    assert.equal(h.usage.used, 2);
  });
});

const imageUpload = (h) => {
  const form = new FormData();
  form.append("file", new Blob([Buffer.from("89504e470d0a1a0a", "hex")], { type: "image/png" }), "scan.png");
  return fetch(`${h.base}/parse`, { method: "POST", body: form });
};

test("OCR failures pass through with their reason and without any content: ocr_failed, ocr_timeout, pixels", async () => {
  const cases = [
    { status: 422, code: "cv_unreadable", details: { reason: "ocr_failed" } },
    { status: 422, code: "cv_unreadable", details: { reason: "ocr_timeout" } },
    { status: 413, code: "cv_too_large", details: { limit: "pixels" } },
  ];
  for (const c of cases) {
    await withHarness(async (h) => {
      // The extra text fields stand for a leaking ai-service: only code, message (<= 300 chars) and details are relayed.
      h.state.ai["/api/resume/parse"] = () => ({ status: c.status, body: { error: c.code, message: "x", details: c.details, text: "SECRET-CV-LINE", lines: ["SECRET-CV-LINE"] } });
      const response = await imageUpload(h);
      const text = await response.text();
      assert.equal(response.status, c.status, c.details.reason || c.details.limit);
      const json = JSON.parse(text);
      assert.equal(json.code, c.code);
      assert.deepEqual(json.details, c.details);
      assert.ok(!text.includes("SECRET-CV-LINE"));
      assert.equal(h.usage.refunds, 0, "work was done: no refund");
    });
  }
});

test("an image upload answered 503 resume_busy is refunded and the code is kept", async () => {
  await withHarness(async (h) => {
    h.state.ai["/api/resume/parse"] = () => ({ status: 503, body: { error: "resume_busy", message: "busy" } });
    const response = await imageUpload(h);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, "resume_busy");
    assert.equal(h.usage.used, 0);
    assert.equal(h.usage.refunds, 1);
  });
});

test("details are filtered to the documented keys: unknown keys and non-allowed values are never relayed", async () => {
  const secret = "SECRET-CV-LINE";
  const cases = [
    { sent: { reason: "ocr_failed", leaked: secret }, expected: { reason: "ocr_failed" } },
    { sent: { reason: secret }, expected: undefined },
    { sent: { limit: secret }, expected: undefined },
    { sent: { reason: "bytes" }, expected: undefined },
    { sent: { limit: "empty" }, expected: undefined },
    { sent: { reason: { nested: secret } }, expected: undefined },
    { sent: { leaked: secret, lines: [secret] }, expected: undefined },
    { sent: [secret], expected: undefined },
    { sent: secret, expected: undefined },
    { sent: {}, expected: undefined },
    { sent: null, expected: undefined },
  ];
  await withHarness(async (h) => {
    for (const c of cases) {
      h.usage.used = 0; // the daily limit is 3
      h.state.ai["/api/resume/parse"] = () => ({ status: 422, body: { error: "cv_unreadable", message: "x", details: c.sent, text: secret } });
      const text = await (await imageUpload(h)).text();
      assert.ok(!text.includes(secret), `no secret for ${JSON.stringify(c.sent)}`);
      assert.deepEqual(JSON.parse(text).details, c.expected, JSON.stringify(c.sent));
    }
  });
});

const REASONS = ["unsupported", "password_protected", "legacy_doc", "macro_enabled", "unsupported_encoding", "embedded_object",
  "empty", "corrupt", "too_short", "glyphs_missing", "archive_limits", "timeout", "parser_failed", "worker_output", "ocr_failed", "ocr_timeout"];
const LIMITS = ["bytes", "pages", "text", "lines", "pixels"];

test("every documented reason and limit is relayed unchanged", async () => {
  await withHarness(async (h) => {
    const all = [...REASONS.map((reason) => ({ reason })), ...LIMITS.map((limit) => ({ limit }))];
    for (const details of all) {
      h.usage.used = 0; // the daily limit is 3
      h.state.ai["/api/resume/parse"] = () => ({ status: 422, body: { error: "cv_unreadable", message: "x", details } });
      assert.deepEqual((await (await imageUpload(h)).json()).details, details);
    }
  });
});
