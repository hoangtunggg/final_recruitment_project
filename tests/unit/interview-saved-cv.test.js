// The interview setup offers the user's saved CVs next to the upload button.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { cvFileOf, cvFromValue, isReadableCv, orderedCvs, selectValueOf } from "../../src/components/interview/interview-cv-source.js";
import { describeInterviewError, isUnauthorized } from "../../src/services/interviewErrors.js";

const pdf = { id: "r1", name: "cv.PDF" };
const main = { id: "r2", name: "main.docx", isDefault: true };
const file = { name: "new.pdf" };
const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("only PDF and DOCX can be picked, the default CV comes first", () => {
  assert.deepEqual([pdf, main, { name: "old.doc" }, { name: "x" }, {}].map(isReadableCv), [true, true, false, false, false]);
  assert.deepEqual(orderedCvs([pdf, main]), [main, pdf]);
});

test("select value and CV choice match each other", () => {
  for (const cv of [null, { kind: "saved", resume: pdf }, { kind: "file", file }]) assert.deepEqual(cvFromValue(selectValueOf(cv), [pdf, main], file), cv);
  assert.equal(cvFromValue("gone", [pdf], file), null);
  assert.equal(cvFromValue("uploaded", [pdf], null), null);
});

test("a saved CV is downloaded, an uploaded file is used as is", async () => {
  const calls = [];
  const fetchFile = async (...args) => { calls.push(args); return "stored"; };
  assert.equal(await cvFileOf(null, fetchFile), null);
  assert.equal(await cvFileOf({ kind: "file", file }, fetchFile), file);
  assert.equal(await cvFileOf({ kind: "saved", resume: pdf }, fetchFile), "stored");
  assert.deepEqual(calls, [["r1", "cv.PDF"]]);
});

test("a failed download has its own message; an expired session still means signing in again", async () => {
  const failing = (status) => cvFileOf({ kind: "saved", resume: pdf }, async () => { throw { response: { status } }; }).catch((e) => e);
  assert.equal(describeInterviewError(await failing(404)).key, "errors.codes.saved_cv_unavailable");
  assert.equal(isUnauthorized(await failing(401)), true);
});

test("every text of the picker exists in vi and en", () => {
  const source = read("components/interview/InterviewCvPicker.jsx");
  const keys = [...source.matchAll(/"setup\.(\w+)"/g)].map((m) => m[1]);
  assert.ok(keys.length >= 9);
  for (const lang of ["vi", "en"]) {
    const { setup, errors } = JSON.parse(read(`i18n/locales/${lang}/interview.json`));
    for (const key of keys) assert.ok(setup[key], `${lang} ${key}`);
    assert.ok(errors.codes.saved_cv_unavailable);
  }
});
