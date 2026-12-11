import assert from "node:assert/strict";
import { test } from "node:test";
import { readGenerateResult } from "../../src/utils/resume-studio/generate-result.js";
import { validTokens } from "../../src/utils/resume-studio/generate-tokens.js";
import { applyReady, placeholderState } from "../../src/utils/resume-studio/generate-flow.js";
import { READY, SOURCES, TARGET, TOKENS, VARIANT } from "./fixtures/generate-v3.js";

const check = (tokens, patch = {}) => validTokens(tokens, patch.sources ?? SOURCES(), patch.variant ?? VARIANT());
const bad = (mut) => { const t = TOKENS(); mut(t); return t; };

test("the contract example is valid and readGenerateResult keeps its tokens", () => {
  assert.equal(check(TOKENS()), true);
  const out = readGenerateResult(READY(), TARGET);
  assert.equal(out.status, "ready");
  assert.equal(out.tokens.length, 5);
  assert.equal(JSON.stringify(out).includes("server text"), false);
});

test("every broken token list makes a ready answer invalid", () => {
  const cases = [
    [], null, "x", Array.from({ length: 81 }, () => TOKENS()[1]),
    bad((t) => { t[0].text = ""; }), bad((t) => { t[1].text = "\n"; }), bad((t) => { t[2].text = "API đăng nhập bằng FastAPI!"; }),
    bad((t) => { t[0].origin = "llm"; }), bad((t) => { t[2].refs = []; }), bad((t) => { t[2].refs = ["f9"]; }), bad((t) => { t[2].refs = ["bad"]; }),
    bad((t) => { t[2].text = "API đăng nhập bằng FASTAPI"; }), // differs from quote.slice, no case rule
    bad((t) => { t[2].start = 12; }), bad((t) => { t[2].end = null; }), bad((t) => { t[3].refs = ["f1"]; }),
    bad((t) => { t[4].refs = ["f1"]; }), bad((t) => { t[4].start = 0; }), bad((t) => { t[0].refs = []; }), bad((t) => { t[0].end = 99; }),
    bad((t) => { t[2].origin = "computed"; }), bad((t) => { t[0].refs = ["f1", "f1", "f1", "f1", "f1"]; }), bad((t) => { t.push(t[1]); }),
    bad((t) => { t[4].text = "[số liệu]"; }), bad((t) => { t[4].text = "[kết quả]"; t.push({ ...t[4] }); }), bad((t) => { t.pop(); t.push(t[1]); }),
  ];
  for (const tokens of cases) assert.equal(readGenerateResult(READY({ tokens }), TARGET).status, "invalid", JSON.stringify(tokens).slice(0, 80));
  for (const bodyless of [undefined, null]) assert.equal(readGenerateResult(READY({ tokens: bodyless }), TARGET).status, "invalid");
});

test("case rule is compared ignoring case; a dates source cannot feed a source token", () => {
  const t = bad((x) => { x[2].text = "api đăng nhập bằng fastapi"; x[2].rule = "case"; });
  assert.equal(check(t, { variant: VARIANT({ value: { id: "b", text: "Xây dựng api đăng nhập bằng fastapi; [kết quả]" } }) }), true);
  assert.equal(check(t), false); // the joined text no longer equals the variant text
  const dates = [{ ref: "c1", kind: "dates", fact_id: null, target: { section: "experience", item_id: "e", bullet_id: null, field: "dates" }, quote: "2020 – 2022", segments: [1] }];
  const asSource = [{ text: "2020", origin: "source", refs: ["c1"], start: 0, end: 4, rule: null }];
  const variant = VARIANT({ value: { id: "b", text: "2020" }, placeholders: [], needs_user_input: false });
  assert.equal(validTokens(asSource, dates, variant), false);
  const computed = [{ text: "2", origin: "computed", refs: ["c1"], start: null, end: null, rule: null }];
  assert.equal(validTokens(computed, dates, VARIANT({ value: { id: "b", text: "2" }, placeholders: [], needs_user_input: false })), true);
  assert.equal(validTokens(computed, SOURCES(), VARIANT({ value: { id: "b", text: "2" }, placeholders: [], needs_user_input: false })), false);
});

test("a summary joins to the string value; placeholders must match the variant 1:1 in order", () => {
  const variant = VARIANT({ value: "Xây dựng API đăng nhập bằng FastAPI; [kết quả]" });
  assert.equal(validTokens(TOKENS(), SOURCES(), variant), true);
  const two = VARIANT({ placeholders: [{ token: "[kết quả]", key: "result", label: "x" }, { token: "[số liệu]", key: "metric", label: "y" }] });
  assert.equal(validTokens(TOKENS(), SOURCES(), two), false);
  assert.equal(validTokens(TOKENS(), SOURCES(), VARIANT({ placeholders: [{ token: "[kết quả]", key: "other", label: "x" }] })), false);
});

const sugg = VARIANT();
const ticked = new Set(["c1"]);
test("placeholderState: empty, invalid and ok per key", () => {
  assert.deepEqual(placeholderState(sugg, {}), { result: "empty" });
  assert.deepEqual(placeholderState(sugg, { result: "   " }), { result: "empty" });
  assert.deepEqual(placeholderState(sugg, { result: "chạy [x]" }), { result: "invalid" });
  assert.deepEqual(placeholderState(sugg, { result: "giảm 30% thời gian" }), { result: "ok" });
});

test("applyReady refuses an unfilled or invalid placeholder and an unticked confirmation", () => {
  const sources = SOURCES();
  assert.equal(applyReady({ suggestion: sugg, inputs: {}, ticked, sources }), false);
  assert.equal(applyReady({ suggestion: sugg, inputs: { result: " " }, ticked, sources }), false);
  assert.equal(applyReady({ suggestion: sugg, inputs: { result: "a [b]" }, ticked, sources }), false);
  assert.equal(applyReady({ suggestion: sugg, inputs: { result: "giảm 30%" }, ticked: new Set(), sources }), false);
  assert.equal(applyReady({ suggestion: sugg, inputs: { result: "giảm 30%" }, ticked, sources: [] }), false);
  assert.equal(applyReady({ suggestion: sugg, inputs: { result: "giảm 30%" }, ticked, sources }), true);
});
