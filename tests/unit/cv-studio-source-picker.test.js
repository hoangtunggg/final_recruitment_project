// The format check runs against the capabilities loaded NOW, not the ones present when the file was chosen.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { uploadState } from "../../src/utils/resume-studio/source-model.js";

const pdf = { name: "cv.pdf", size: 1000 };
const loaded = { formats: [{ extensions: [".pdf", ".docx"] }], max_file_bytes: 5 * 1024 * 1024 };

test("while capabilities load: no format error and parse stays disabled", () => {
  for (const caps of [undefined, null, {}, { formats: [] }]) {
    assert.deepEqual(uploadState(pdf, caps), { problem: null, ready: false });
  }
});

test("a PDF chosen before capabilities arrived is accepted once they load", () => {
  assert.deepEqual(uploadState(pdf, undefined), { problem: null, ready: false });
  assert.deepEqual(uploadState(pdf, loaded), { problem: null, ready: true });
});

test("an unsupported format still errors once capabilities are loaded", () => {
  assert.deepEqual(uploadState({ name: "cv.exe", size: 10 }, loaded), { problem: "unsupported", ready: false });
  assert.equal(uploadState({ name: "cv.pdf", size: 0 }, loaded).problem, "empty");
  assert.equal(uploadState({ name: "cv.pdf", size: 6 * 1024 * 1024 }, loaded).problem, "too_large");
});

test("no file selected: nothing to report, not ready", () => {
  assert.deepEqual(uploadState(null, loaded), { problem: null, ready: false });
});

test("SourcePicker derives the problem at render instead of storing it at selection", () => {
  const source = readFileSync(new URL("../../src/components/cv-studio/SourcePicker.jsx", import.meta.url), "utf8");
  assert.match(source, /uploadState\(file, capabilities\)/);
  assert.doesNotMatch(source, /setFileProblem\(next \? checkFile/);
});
