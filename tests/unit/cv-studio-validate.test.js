// validateResume / validateSuggestion against the shared contract and hand-written samples.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateResume, SUPPORTED_CONTRACT_VERSION } from "../../src/utils/resume-studio/validate-resume.js";
import { validateSuggestion } from "../../src/utils/resume-studio/validate-suggestion.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const contract = JSON.parse(readFileSync(file, "utf8"));
const clone = (v) => JSON.parse(JSON.stringify(v));
const base = () => clone(contract.resumes.base);

test("supported contract version is 1.0", () => assert.equal(SUPPORTED_CONTRACT_VERSION, "1.0"));

for (const s of contract.invalid_suggestions) {
  test(`invalid suggestion ${s.id}`, () => {
    const err = validateSuggestion(clone(s.suggestion));
    assert.ok(err, "must be rejected");
    assert.equal(err.code, "invalid_suggestion");
    assert.equal(typeof err.path, "string");
  });
}

test("every valid case suggestion passes validateSuggestion", () => {
  for (const c of contract.cases) assert.equal(validateSuggestion(clone(c.suggestion)), null, c.id);
});

const mutations = {
  "unknown key": (r) => { r.basics.date_of_birth = "x"; },
  "missing key": (r) => { delete r.basics.summary; },
  "wrong version": (r) => { r.schema_version = "2.0"; },
  "bad language": (r) => { r.language = "fr"; },
  "bad id": (r) => { r.experience[0].id = "Bad Id"; },
  "id with trailing newline": (r) => { r.experience[0].id = "exp_9\n"; },
  "duplicate id": (r) => { r.experience[0].bullets[0].id = r.experience[0].id; },
  "bad date": (r) => { r.experience[0].start_date = "2020-13"; },
  "start_date present": (r) => { r.experience[0].start_date = "present"; },
  "unicode digit date": (r) => { r.experience[0].start_date = "٢٠٢٠"; },
  "javascript url": (r) => { r.basics.links[0].url = "javascript:alert(1)"; },
  "uppercase url scheme": (r) => { r.basics.links[0].url = "HTTP://example.com"; },
  "control char": (r) => { r.basics.headline = "a\u0001b"; },
  "newline outside summary": (r) => { r.basics.headline = "a\nb"; },
  "blank text": (r) => { r.basics.headline = "   "; },
  "lone surrogate": (r) => { r.basics.headline = "a\ud800b"; },
  "headline too long": (r) => { r.basics.headline = "x".repeat(201); },
  "too many links": (r) => { r.basics.links = Array.from({ length: 11 }, (_, i) => ({ id: `l${i}`, type: "other", url: "https://a.b" })); },
  "total chars": (r) => { r.basics.summary = "x".repeat(2000); r.custom_sections = Array.from({ length: 6 }, (_, i) => ({ id: `cs${i}`, title: "t", items: Array.from({ length: 20 }, (_, j) => ({ id: `cs${i}_${j}`, text: "y".repeat(1000) })) })); },
  "not an object": () => "text",
};
for (const [name, fn] of Object.entries(mutations)) {
  test(`validateResume rejects: ${name}`, () => {
    const r = base();
    const out = fn(r);
    const err = validateResume(typeof out === "string" ? out : r);
    assert.ok(err, "must be rejected");
    assert.equal(typeof err.code, "string");
    assert.ok(!JSON.stringify(err).includes("alert"), "no content in the error");
  });
}

test("validateResume accepts the base sample and astral characters counted as one", () => {
  const r = base();
  assert.equal(validateResume(r), null);
  r.basics.headline = "😀".repeat(200);
  assert.equal(validateResume(r), null);
  r.basics.headline = "😀".repeat(201);
  assert.ok(validateResume(r));
});

test("U+3000 only is not blank", () => {
  const r = base();
  r.basics.headline = "　";
  assert.equal(validateResume(r), null);
});

// Test-only cross-check with the exported JSON Schema (ajv 6 is a devDependency, never imported by src).
// A missing ajv must FAIL the run, not skip the check: run `npm install`.
const require = createRequire(import.meta.url);
let Ajv;
try { Ajv = require("ajv"); } catch (error) { throw new Error(`ajv is required by this test (devDependency, run "npm install"): ${error.message}`); }
const schemaFile = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/resume-studio.schema.json", import.meta.url));

test("JSON Schema cross-check: schema is a necessary condition of the JS validators", () => {
  const schema = JSON.parse(readFileSync(schemaFile, "utf8"));
  const ajv = new Ajv();
  const schemaResume = ajv.compile(schema.resume);
  const schemaSuggestion = ajv.compile(schema.suggestion);
  for (const [name, r] of Object.entries(contract.resumes)) assert.ok(schemaResume(r), `resume ${name}`);
  for (const c of contract.cases) {
    assert.ok(schemaSuggestion(c.suggestion), `suggestion ${c.id}`);
    if (!c.expected.error) assert.ok(schemaResume(contract.resumes[c.expected.resume]), `result ${c.id}`);
  }
  // Whatever the schema rejects, validateSuggestion must reject too (it is stricter, never looser).
  for (const s of contract.invalid_suggestions) {
    if (!schemaSuggestion(s.suggestion)) assert.ok(validateSuggestion(s.suggestion), s.id);
  }
  for (const [name, fn] of Object.entries(mutations)) {
    const r = base();
    const out = fn(r);
    const doc = typeof out === "string" ? out : r;
    if (!schemaResume(doc)) assert.ok(validateResume(doc), name);
  }
});
