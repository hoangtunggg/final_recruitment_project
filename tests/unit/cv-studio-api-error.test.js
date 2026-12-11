import assert from "node:assert/strict";
import { test } from "node:test";
import { InterviewApiError, toApiError } from "../../src/services/interview-api-error.js";

const res = (status, body) => ({ status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });

test("ai-service shape keeps code, message and details", async () => {
  const e = await toApiError(res(415, { error: "cv_invalid_format", message: "Sai định dạng", details: { reason: "macro_enabled" } }));
  assert.ok(e instanceof InterviewApiError);
  assert.equal(e.status, 415);
  assert.equal(e.code, "cv_invalid_format");
  assert.equal(e.serverMessage, "Sai định dạng");
  assert.deepEqual(e.details, { reason: "macro_enabled" });
});

test("service shape keeps code and details", async () => {
  const e = await toApiError(res(409, { success: false, error: "Revision conflict", code: "document_revision_conflict", details: { current_revision: 7 } }));
  assert.equal(e.code, "document_revision_conflict");
  assert.equal(e.details.current_revision, 7);
  assert.equal(e.serverMessage, undefined);
  assert.equal(e.message, "HTTP 409");
});

test("no details, non-JSON, array details", async () => {
  assert.equal((await toApiError(res(404, { success: false, error: "Not found", code: "x" }))).details, undefined);
  const html = await toApiError(res(502, "<html>Bad gateway</html>"));
  assert.equal(html.status, 502);
  assert.equal(html.code, undefined);
  assert.equal(html.details, undefined);
  assert.equal((await toApiError(res(400, { error: "x_y", details: [1] }))).details, undefined);
  assert.equal((await toApiError(res(500, "null"))).message, "HTTP 500");
});

test("old constructor usage still works", () => {
  const e = new InterviewApiError("stream_cut", { stream: true });
  assert.equal(e.stream, true);
  assert.equal(e.details, undefined);
  assert.equal(e.name, "InterviewApiError");
});
