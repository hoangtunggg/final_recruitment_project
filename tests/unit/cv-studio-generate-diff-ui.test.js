import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { generateReasonKey } from "../../src/utils/resume-studio/generate-result.js";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const load = (lang) => JSON.parse(src(`i18n/locales/${lang}/cvStudio.json`));
const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const C = "components/cv-studio/";
const vi = load("vi");
const en = load("en");

test("i18n: the new diff, placeholder and reason keys exist in vi and en with the same shape", () => {
  const need = [
    ...["yours", "suggestion", "dropped", "changedFrom", "placeholder", "computed", "added", "kept", "unused", "unchanged", "legend", "replaced"].map((k) => `generate.diff.${k}`),
    "generate.placeholder.metric", "generate.placeholder.result", "generate.placeholder.hint", "generate.reasons.invalid_plan", "generate.status.readyFill",
    "generate.kinds.dates", "generate.summaryNote",
  ];
  for (const lang of [vi, en]) {
    const keys = new Set(flat(lang));
    for (const k of need) assert.ok(keys.has(k), `missing ${k}`);
    for (const gone of ["cross_source", "no_user_fact", "unsupported_span", "lost_clause"]) assert.equal(keys.has(`generate.reasons.${gone}`), false, gone);
  }
  assert.deepEqual(flat(vi).sort(), flat(en).sort());
});

test("the intro says the text is built from the user's own words, may read stiffly and can be edited", () => {
  assert.match(vi.generate.intro, /lời của bạn/);
  assert.match(vi.generate.intro, /cứng/);
  assert.match(vi.generate.intro, /sửa/);
  assert.match(en.generate.intro, /your own words/);
  assert.match(en.generate.intro, /stiff/);
  assert.match(en.generate.intro, /edit/);
  assert.match(vi.generate.reasons.invalid_plan, /thử lại|ít|ngắn/);
  assert.equal(generateReasonKey("rejected", "invalid_plan", "summary"), "generate.reasons.invalid_plan");
});

test("GenerationDiff: provenance is never colour only (text labels, sr-only, strike, chip), uses diffView and the i18n words", () => {
  const code = src(`${C}GenerationDiff.jsx`);
  assert.match(code, /diffView\(/);
  assert.match(code, /unusedFacts\(/);
  assert.match(code, /isUnchanged\(/);
  assert.match(code, /sr-only/);
  assert.match(code, /line-through/);
  assert.match(code, /generate\.diff\.dropped/);
  assert.match(code, /generate\.diff\.changedFrom/);
  assert.match(code, /generate\.diff\.placeholder/);
  assert.match(code, /generate\.diff\.computed/);
  assert.match(code, /data-testid="generation-diff"/);
  assert.match(code, /data-state=/);
});

test("GenerateBody shows the diff, a summary has no facts form and gets no facts", () => {
  const body = src(`${C}GenerateBody.jsx`);
  assert.match(body, /<GenerationDiff /);
  assert.match(body, /task === "bullet" && <FactsForm/);
  assert.match(body, /onUse\(outcome\)/);
  const summary = src(`${C}GenerateSummaryDialog.jsx`);
  assert.doesNotMatch(summary, /FactsForm|dialog\.facts/);
  assert.match(summary, /facts: \[\]/);
  assert.match(src("utils/resume-studio/generate-model.js"), /summaryOptionsEstimate/);
});

test("SuggestionDialog: generated suggestions show the diff, ask every placeholder from i18n, never apply without confirmation", () => {
  const code = src(`${C}SuggestionDialog.jsx`);
  assert.match(code, /<GenerationDiff /);
  assert.match(code, /placeholderState\(/);
  assert.match(code, /generate\.placeholder\.\$\{/);
  assert.match(code, /applyReady\(/);
  assert.match(code, /disabled=\{!ready\}/);
  assert.match(code, /data-testid=\{`confirmation-\$\{c\.id\}`\}/);
  assert.doesNotMatch(code, /checked=\{true\}|defaultChecked/);
  assert.match(code, /aria-required|required/);
});

test("tokens travel with the sources from the generate result to the dialog (never stored)", () => {
  assert.match(src("utils/resume-studio/generate-flow.js"), /request\(outcome\.variant, ORIGIN_GENERATED, outcome\.sources, outcome\.tokens, outcome\.planner\)/);
  assert.match(src("hooks/useSuggestionFlow.js"), /pendingTokens/);
  assert.match(src("utils/resume-studio/apply-notice-model.js"), /tokens: state\?\.tokens \?\? \[\], planner: state\?\.planner \?\? null/);
  assert.match(src("pages/cv-studio/StudioDocumentPage.jsx"), /tokens=\{flow\.pendingTokens\}/);
  assert.match(src("utils/resume-studio/generate-result.js"), /validTokens\(/);
  for (const f of ["utils/resume-studio/generate-diff.js", "utils/resume-studio/generate-tokens.js", `${C}GenerationDiff.jsx`]) {
    const code = src(f);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|console\.|toast\(/, f);
    assert.ok(code.split("\n").length <= 200, f);
  }
});
