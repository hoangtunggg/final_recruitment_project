import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isContractSupported, isStaleCode, needsDialog, previewAfter, runSuggestion } from "../../src/utils/resume-studio/apply-flow.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const contract = JSON.parse(readFileSync(file, "utf8"));
const clone = (v) => JSON.parse(JSON.stringify(v));
const find = (id) => contract.cases.find((c) => c.id === id);
const baseResume = () => clone(contract.resumes.base);

test("only contract 1.0 is supported", () => {
  assert.equal(isContractSupported("1.0"), true);
  for (const v of ["1.1", "2.0", undefined, null, ""]) assert.equal(isContractSupported(v), false);
});

test("one click when nothing to type or confirm, dialog otherwise", () => {
  const plain = find("add-basics-headline").suggestion;
  assert.equal(needsDialog(plain), false);
  const needy = contract.cases.find((c) => c.suggestion.placeholders.length > 0 || c.suggestion.confirmations.length > 0);
  assert.ok(needy, "fixture has a case with inputs or confirmations");
  assert.equal(needsDialog(needy.suggestion), true);
});

test("runSuggestion applies a valid suggestion without mutating the input", () => {
  const c = find("add-basics-headline");
  const resume = baseResume();
  const before = JSON.stringify(resume);
  const out = runSuggestion(resume, clone(c.suggestion), c.inputs, c.confirmed);
  assert.equal(out.basics.headline, c.suggestion.value);
  assert.equal(JSON.stringify(resume), before);
});

test("stale cases fail with a stale code and change nothing; input errors are not stale", () => {
  let staleSeen = 0;
  for (const c of contract.cases) {
    const code = c.expected?.error;
    if (!code) continue;
    const resume = clone(contract.resumes[c.resume]);
    const before = JSON.stringify(resume);
    assert.throws(() => runSuggestion(resume, clone(c.suggestion), c.inputs, c.confirmed), (e) => e.code === code, c.id);
    assert.equal(JSON.stringify(resume), before, c.id);
    if (isStaleCode(code)) staleSeen += 1;
  }
  assert.ok(staleSeen > 0);
  for (const code of ["missing_input", "invalid_input", "confirmation_required", "invalid_confirmation", "unexpected_input"]) {
    assert.equal(isStaleCode(code), false, code);
  }
});

test("a malformed suggestion is rejected before applying", () => {
  const bad = clone(contract.invalid_suggestions[0].suggestion);
  assert.throws(() => runSuggestion(baseResume(), bad, {}, []), (e) => e.code === "invalid_suggestion");
});

test("previewAfter fills typed inputs in one pass", () => {
  const s = { value: "Dùng [N] người", placeholders: [{ token: "[N]", key: "n", label: "Số" }] };
  assert.equal(previewAfter(s, { n: "5" }), "Dùng 5 người");
  assert.equal(previewAfter(s, {}), "Dùng [N] người");
  assert.equal(previewAfter({ value: { id: "b", text: "Có [N]" }, placeholders: s.placeholders }, { n: "[N]" }), "Có [N]");
  assert.equal(previewAfter({ value: { id: "x", items: [] }, placeholders: [] }), null);
});
