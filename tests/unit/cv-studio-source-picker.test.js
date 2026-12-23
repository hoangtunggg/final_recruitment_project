// The format check runs against the capabilities loaded NOW, for uploads and for library resumes alike.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { savedCopiesOf, sourceState } from "../../src/utils/resume-studio/source-model.js";

const pdf = { name: "cv.pdf", size: 1000 };
const loaded = { formats: [{ extensions: [".pdf", ".docx"] }], max_file_bytes: 5 * 1024 * 1024, features: { parse: true } };
const upload = (file, capabilities) => sourceState({ mode: "upload", file, capabilities });
const library = (resume, capabilities, downloadProblem) => sourceState({ mode: "library", resume, capabilities, downloadProblem });

for (const [mode, pick] of [
  ["upload", (caps) => upload(pdf, caps)],
  ["library", (caps) => library({ id: 1, name: "cv.pdf" }, caps)],
]) {
  test(`${mode}: while capabilities load there is no error and parse stays disabled`, () => {
    for (const caps of [undefined, null]) {
      assert.deepEqual(pick(caps), { problem: null, ready: false, unavailable: false });
    }
  });

  test(`${mode}: a file chosen before capabilities arrived is accepted once they load`, () => {
    assert.equal(pick(undefined).ready, false);
    assert.deepEqual(pick(loaded), { problem: null, ready: true, unavailable: false });
  });

  test(`${mode}: loaded capabilities without formats or with parse off are "not available"`, () => {
    for (const caps of [{ ...loaded, formats: [] }, { ...loaded, formats: [{}] }, { ...loaded, features: { parse: false } }, { ...loaded, features: {} }]) {
      assert.deepEqual(pick(caps), { problem: null, ready: false, unavailable: true });
    }
  });
}

test("upload: unsupported, empty and too large are reported once capabilities are loaded", () => {
  assert.deepEqual(upload({ name: "cv.exe", size: 10 }, loaded), { problem: "unsupported", ready: false, unavailable: false });
  assert.equal(upload({ name: "cv.pdf", size: 0 }, loaded).problem, "empty");
  assert.equal(upload({ name: "cv.pdf", size: 6 * 1024 * 1024 }, loaded).problem, "too_large");
});

test("library: an unsupported extension is reported only after capabilities load", () => {
  const doc = { id: 2, name: "old.doc" };
  assert.deepEqual(library(doc, undefined), { problem: null, ready: false, unavailable: false });
  assert.deepEqual(library(doc, loaded), { problem: "legacy_doc", ready: false, unavailable: false });
});

test("library: a problem found after download blocks parse; none selected is not ready", () => {
  assert.deepEqual(library({ id: 1, name: "cv.pdf" }, loaded, "too_large"), { problem: "too_large", ready: false, unavailable: false });
  assert.deepEqual(library(null, loaded), { problem: null, ready: false, unavailable: false });
});

test("no upload chosen: nothing to report, not ready", () => {
  assert.deepEqual(upload(null, loaded), { problem: null, ready: false, unavailable: false });
});

test("SourcePicker takes ready and the problem from sourceState only", () => {
  const source = readFileSync(new URL("../../src/components/cv-studio/SourcePicker.jsx", import.meta.url), "utf8");
  assert.match(source, /sourceState\(/);
  assert.doesNotMatch(source, /Boolean\(/);
  assert.doesNotMatch(source, /checkFile\(next/);
});

test("savedCopiesOf: only documents made from the chosen library CV, list order kept", () => {
  const docs = [{ id: "b", source_resume_id: "r1" }, { id: "x", source_resume_id: "r2" }, { id: "m", source_resume_id: null }, { id: "a", source_resume_id: "r1" }];
  assert.deepEqual(savedCopiesOf(docs, "r1").map((d) => d.id), ["b", "a"]);
  assert.deepEqual(savedCopiesOf(docs, undefined), []);
  assert.deepEqual(savedCopiesOf(undefined, "r1"), []);
});
