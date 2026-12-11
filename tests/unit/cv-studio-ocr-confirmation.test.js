// Phase 11 FE-A: low-confidence OCR lines/fields on the confirmation screen. The server sends warnings only (no score).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { confirmationReducer, createConfirmationState, summaryWarnings } from "../../src/utils/resume-studio/parse-confirmation-state.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const baseResume = () => JSON.parse(readFileSync(file, "utf8")).resumes.base;
const response = (over = {}) => ({
  resume: baseResume(),
  extraction_info: { source_format: "image", extraction_method: "ocr", ocr_used: true },
  field_confidence: { "basics/full_name": "needs_review", "basics/headline": "needs_review" },
  warnings: [
    { code: "language_uncertain", target: null },
    { code: "low_ocr_confidence", target: null, lines: [4, 11] },
    { code: "low_ocr_confidence", target: "basics/headline", lines: [4] },
    { code: "low_ocr_confidence", target: "experience/exp_1/bullets/exp_1_b1/text", lines: [11] },
  ],
  unassigned_lines: [{ line: 11, text: "abc", reason: "unclassified" }],
  ...over,
});

test("state reads ocrUsed and the low line / key sets from warnings", () => {
  const s = createConfirmationState(response());
  assert.equal(s.ocrUsed, true);
  assert.deepEqual([...s.lowOcrLines].sort((a, b) => a - b), [4, 11]);
  assert.deepEqual([...s.lowOcrKeys].sort(), ["basics/headline", "experience/exp_1/bullets/exp_1_b1/text"]);
  assert.ok(s.lowOcrLines instanceof Set && s.lowOcrKeys instanceof Set);
});

test("a text document has no OCR state and malformed warning data is ignored", () => {
  const s = createConfirmationState(response({ extraction_info: { ocr_used: false }, warnings: [] }));
  assert.equal(s.ocrUsed, false);
  assert.equal(s.lowOcrLines.size + s.lowOcrKeys.size, 0);
  const odd = createConfirmationState(response({ extraction_info: undefined, warnings: [
    { code: "low_ocr_confidence", target: null, lines: [3, "x", 2.5, -1, null] },
    { code: "low_ocr_confidence", target: null },
    { code: "low_ocr_confidence", target: 7, lines: [1] },
  ] }));
  assert.equal(odd.ocrUsed, false);
  assert.deepEqual([...odd.lowOcrLines], [3]);
  assert.equal(odd.lowOcrKeys.size, 0);
});

test("editing a field drops its key and the keys below it from lowOcrKeys; other keys stay", () => {
  const s = createConfirmationState(response());
  const a = confirmationReducer(s, { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "Mới" });
  assert.deepEqual([...a.lowOcrKeys], ["experience/exp_1/bullets/exp_1_b1/text"]);
  const b = confirmationReducer(s, { type: "replace_resume", resume: baseResume(), confidenceKey: "experience/exp_1/bullets" });
  assert.deepEqual([...b.lowOcrKeys], ["basics/headline"]);
  assert.equal(s.lowOcrKeys.size, 2); // previous state untouched
  assert.deepEqual([...a.lowOcrLines].sort((x, y) => x - y), [4, 11]); // line badges belong to the source text, kept
});

test("summaryWarnings collapses low_ocr_confidence into one item with the line count; other codes unchanged and in order", () => {
  const s = createConfirmationState(response());
  assert.deepEqual(summaryWarnings(s), [{ code: "language_uncertain", target: null }, { code: "low_ocr_confidence", count: 2 }]);
  const plain = createConfirmationState(response({ warnings: [{ code: "invalid_date", target: "x" }] }));
  assert.deepEqual(summaryWarnings(plain), [{ code: "invalid_date", target: "x" }]);
  assert.equal(summaryWarnings(createConfirmationState(response({ warnings: [] }))).length, 0);
});
