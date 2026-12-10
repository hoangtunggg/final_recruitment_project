import assert from "node:assert/strict";
import test from "node:test";
import { acceptAttribute, allowedExtensions, checkFile, extensionOf, formatBytes } from "../../src/utils/resume-studio/source-model.js";
import { hasJobBasis, impactPoints, isDegraded, issueSuggestion, safeHttpUrl, scoreGroups } from "../../src/utils/resume-studio/review-model.js";

const caps = { max_file_bytes: 5 * 1024 * 1024, formats: [{ id: "pdf", extensions: [".pdf"] }, { id: "docx", extensions: [".docx"] }] };

test("formats, accept and size come from capabilities", () => {
  assert.deepEqual(allowedExtensions(caps), [".pdf", ".docx"]);
  assert.equal(acceptAttribute(caps), ".pdf,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(acceptAttribute(undefined), "");
  assert.equal(formatBytes(caps.max_file_bytes), "5 MB");
  assert.equal(formatBytes(512 * 1024), "512 KB");
  assert.equal(extensionOf("CV.Final.PDF"), ".pdf");
  assert.equal(extensionOf("noext"), "");
});

test("checkFile", () => {
  assert.equal(checkFile({ name: "a.pdf", size: 10 }, caps), null);
  assert.equal(checkFile({ name: "a.DOCX", size: 10 }, caps), null);
  assert.equal(checkFile({ name: "a.doc", size: 10 }, caps), "legacy_doc");
  assert.equal(checkFile({ name: "a.pdf", size: caps.max_file_bytes + 1 }, caps), "too_large");
  assert.equal(checkFile({ name: "a.pdf", size: 0 }, caps), "empty");
  assert.equal(checkFile({ name: "a.pdf", size: 10 }, undefined), "unsupported");
});

test("score groups skip a missing job match and keep basis and degraded separate", () => {
  const result = { score_basis: "without_jd", sub_scores: { jd_match: null, content: { score: 20.5, max: 30 }, format: { score: 19, max: 25 }, standards: { score: 20, max: 25 } }, flags: { degraded: true } };
  assert.deepEqual(scoreGroups(result).map((g) => g.id), ["content", "format", "standards"]);
  assert.equal(hasJobBasis(result), false);
  assert.equal(hasJobBasis({ score_basis: "with_jd" }), true);
  assert.equal(isDegraded({ degraded: false, result }), true);
  assert.equal(isDegraded({ degraded: false, result: { flags: {} } }), false);
});

test("issue helpers", () => {
  assert.equal(issueSuggestion({ suggestion_status: "ready", suggestion: { op: "add" } }).op, "add");
  assert.equal(issueSuggestion({ suggestion_status: "unavailable", suggestion: null }), null);
  assert.equal(issueSuggestion({ suggestion_status: "ready", suggestion: null }), null);
  assert.equal(impactPoints({ impact: 3.4 }), 3);
  assert.equal(impactPoints({ impact: 0 }), 0);
  assert.equal(impactPoints({}), 0);
});

test("safeHttpUrl keeps http(s) only", () => {
  assert.equal(safeHttpUrl("https://github.com/example"), "https://github.com/example");
  assert.equal(safeHttpUrl("http://example.com/a"), "http://example.com/a");
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "mailto:a@b.co", "ftp://x.y", "example.com", "", null, undefined, 5]) {
    assert.equal(safeHttpUrl(bad), null, String(bad));
  }
});
