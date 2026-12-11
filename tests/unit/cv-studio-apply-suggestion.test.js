// Runs every case of the shared AI contract (apply-suggestion-cases.v1.json) against the JS implementation.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { ApplySuggestionError, applySuggestion } from "../../src/utils/resume-studio/apply-suggestion.js";
import { validateResume } from "../../src/utils/resume-studio/validate-resume.js";
import { validateSuggestion } from "../../src/utils/resume-studio/validate-suggestion.js";
import { newItemId } from "../../src/utils/resume-studio/new-item-id.js";

const dir = new URL("../../src/utils/resume-studio/fixtures/v1/", import.meta.url);
const readText = (name) => readFileSync(fileURLToPath(new URL(name, dir)), "utf8");
const contract = JSON.parse(readText("apply-suggestion-cases.v1.json"));
const clone = (v) => JSON.parse(JSON.stringify(v));

test("fixtures match contract-source.json sha256", () => {
  const source = JSON.parse(readText("contract-source.json"));
  for (const [name, meta] of Object.entries(source.files)) {
    assert.equal(createHash("sha256").update(readFileSync(fileURLToPath(new URL(name, dir)))).digest("hex"), meta.sha256, name);
  }
  assert.equal(contract.contract_version, "1.0");
});

test("every named resume in the cases file is valid", () => {
  for (const [name, resume] of Object.entries(contract.resumes)) assert.equal(validateResume(resume), null, name);
});

for (const c of contract.cases) {
  test(`case ${c.id}`, () => {
    const resume = clone(contract.resumes[c.resume]);
    const before = clone(resume);
    const suggestion = clone(c.suggestion);
    const suggestionBefore = clone(suggestion);
    assert.equal(validateSuggestion(suggestion), null, "case suggestions are valid models");
    const run = () => applySuggestion(resume, suggestion, clone(c.inputs), c.confirmed);
    if (c.expected.error) {
      assert.throws(run, (e) => e instanceof ApplySuggestionError && e.code === c.expected.error);
    } else {
      const result = run();
      assert.deepEqual(result, contract.resumes[c.expected.resume]);
      assert.equal(validateResume(result), null);
    }
    assert.deepEqual(resume, before, "input resume not mutated");
    assert.deepEqual(suggestion, suggestionBefore, "suggestion not mutated");
  });
}

test("result shares no object with the suggestion value", () => {
  const c = contract.cases.find((x) => x.suggestion.target.section === "experience" && x.suggestion.op === "add" && x.suggestion.target.item_id === null && !x.expected.error);
  const suggestion = clone(c.suggestion);
  const result = applySuggestion(clone(contract.resumes[c.resume]), suggestion, c.inputs, c.confirmed);
  result.experience[0].bullets.length = 0;
  assert.notEqual(suggestion.value.bullets.length, 0);
});

test("newItemId follows the id pattern and is unique", () => {
  const a = newItemId("exp");
  assert.match(a, /^exp_[0-9a-f]{32}$/);
  assert.notEqual(a, newItemId("exp"));
  assert.ok(a.length <= 64);
});
