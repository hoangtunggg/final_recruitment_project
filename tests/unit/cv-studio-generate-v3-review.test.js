// Review follow-ups for gen.v3: code-point offsets, summary refusal actions, planner source label, mutant-killing cases.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { diffView } from "../../src/utils/resume-studio/generate-diff.js";
import { initialTicked } from "../../src/utils/resume-studio/generate-flow.js";
import { plannerKey, readGenerateResult, reasonAction } from "../../src/utils/resume-studio/generate-result.js";
import { PLACEHOLDER_KEYS, validTokens } from "../../src/utils/resume-studio/generate-tokens.js";
import { CONF, READY, SOURCES, TARGET, TOKENS, VARIANT } from "./fixtures/generate-v3.js";

const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const tok = (text, origin, refs, start, end, rule) => ({ text, origin, refs, start, end, rule });
const plain = (text) => VARIANT({ value: { id: "b", text }, placeholders: [], needs_user_input: false });
const fact = (quote) => [{ ref: "f1", kind: "user_fact", fact_id: "fact_1", target: null, quote, segments: [1] }];

// "Tôi 🚀 làm API đăng nhập" : the rocket is one code point (2 UTF-16 units). Code points: làm = 6..9, "API đăng nhập" = 10..23.
const EMOJI = "Tôi 🚀 làm API đăng nhập";
test("M1: ranges count code points: an emoji before the range does not shift it", () => {
  const tokens = [tok("Xây dựng", "allowlist", ["f1"], 6, 9, "verb:vi.lam.build"), tok(" ", "allowlist", [], null, null, "join:space"), tok("API đăng nhập", "source", ["f1"], 10, 23, null)];
  assert.equal(validTokens(tokens, fact(EMOJI), plain("Xây dựng API đăng nhập")), true);
  assert.equal(readGenerateResult(READY({ sources: fact(EMOJI), tokens, variant: plain("Xây dựng API đăng nhập") }), TARGET).status, "ready");
  const past = tokens.map((t, i) => (i === 2 ? { ...t, end: 24 } : t)); // one past the last code point
  assert.equal(validTokens(past, fact(EMOJI), plain("Xây dựng API đăng nhập ")), false);
});

test("M1: a range that holds an astral character, and astral letters in the text", () => {
  const q = "Ship 🚀🚀 on 𝓐PI now";
  const inside = [tok("🚀🚀 on", "source", ["f1"], 5, 10, null)];
  assert.equal(validTokens(inside, fact(q), plain("🚀🚀 on")), true);
  const math = [tok("𝓐PI", "source", ["f1"], 11, 14, null)];
  assert.equal(validTokens(math, fact(q), plain("𝓐PI")), true);
  const utf16 = [tok("𝓐PI", "source", ["f1"], 13, 17, null)]; // UTF-16 offsets are wrong now
  assert.equal(validTokens(utf16, fact(q), plain("𝓐PI")), false);
  const wholeEnd = [tok("now", "source", ["f1"], 15, 18, null)];
  assert.equal(validTokens(wholeEnd, fact(q), plain("now")), true);
  assert.equal(validTokens([tok("now", "source", ["f1"], 15, 19, null)], fact(q), plain("now")), false);
});

test("M1: the 800-character text limit counts code points", () => {
  const long = "🚀".repeat(800);
  assert.equal(validTokens([tok(long, "allowlist", [], null, null, "join:space")], fact("x"), plain(long)), true);
  const over = "🚀".repeat(801);
  assert.equal(validTokens([tok(over, "allowlist", [], null, null, "join:space")], fact("x"), plain(over)), false);
});

test("M1: the word diff uses code-point ranges too", () => {
  const tokens = [tok("Xây dựng", "allowlist", ["f1"], 6, 9, "verb:vi.lam.build"), tok(" ", "allowlist", [], null, null, "join:space"), tok("API đăng nhập", "source", ["f1"], 10, 23, null)];
  const { sourcesView, resultView } = diffView(tokens, fact(EMOJI));
  assert.deepEqual(sourcesView[0].words.map((w) => [w.text, w.state]), [["Tôi", "dropped"], ["🚀", "dropped"], ["làm", "replaced"], ["API", "kept"], ["đăng", "kept"], ["nhập", "kept"]]);
  assert.equal(resultView[0].from, "làm");
  const after = diffView([tok("🚀", "source", ["f1"], 3, 4, null)], fact("Ai 🚀 x")).sourcesView[0].words;
  assert.deepEqual(after.map((w) => [w.text, w.state]), [["Ai", "dropped"], ["🚀", "kept"], ["x", "dropped"]]);
});

test("L: a refused summary only offers retry where a retry can change the answer", () => {
  for (const code of ["insufficient_facts", "no_candidate", "contains_pii", "injection", "language_mismatch"]) assert.equal(reasonAction(code, "summary"), "none", code);
  assert.equal(reasonAction("insufficient_facts", "bullet"), "edit_facts");
  assert.equal(reasonAction("invalid_plan", "summary"), "retry");
  assert.equal(reasonAction("llm_error", "summary"), "retry");
});

test("F3: the case rule accepts only a case difference", () => {
  const q = fact("Tôi đã làm API");
  const ok = [tok("api", "source", ["f1"], 11, 14, "case")];
  assert.equal(validTokens(ok, q, plain("api")), true);
  assert.equal(validTokens([tok("xyz", "source", ["f1"], 11, 14, "case")], q, plain("xyz")), false);
  assert.equal(validTokens([tok("api", "source", ["f1"], 11, 14, null)], q, plain("api")), false); // no case rule: exact match
});

test("F6: computed needs dates sources only (the ref exists, it is just not dates)", () => {
  const computed = [tok("2", "computed", ["f1"], null, null, null)];
  assert.equal(validTokens(computed, SOURCES(), plain("2")), false);
  const dates = [{ ref: "f1", kind: "dates", fact_id: null, target: { section: "experience", item_id: "e", bullet_id: null, field: "dates" }, quote: "2020 – 2022", segments: [1] }];
  assert.equal(validTokens(computed, dates, plain("2")), true);
});

test("F7: 80 tokens are valid, 81 are not (each list joins to the variant text)", () => {
  const many = (n) => Array.from({ length: n }, () => tok("a", "allowlist", [], null, null, "join:space"));
  assert.equal(validTokens(many(80), SOURCES(), plain("a".repeat(80))), true);
  assert.equal(validTokens(many(81), SOURCES(), plain("a".repeat(81))), false);
});

test("F8: the range may end at the quote length and not one past it", () => {
  const verb = (end) => [tok("Xây dựng", "allowlist", ["f1"], 7, end, "verb:vi.lam.build")];
  const len = SOURCES()[0].quote.length;
  assert.equal(validTokens(verb(len), SOURCES(), plain("Xây dựng")), true);
  assert.equal(validTokens(verb(len + 1), SOURCES(), plain("Xây dựng")), false);
});

test("F22: only metric and result are placeholder keys, even when the variant declares another", () => {
  assert.deepEqual([...PLACEHOLDER_KEYS].sort(), ["metric", "result"]);
  const other = [tok("[x]", "placeholder", [], null, null, "other")];
  assert.equal(validTokens(other, SOURCES(), VARIANT({ value: { id: "b", text: "[x]" }, placeholders: [{ token: "[x]", key: "other", label: "x" }] })), false);
  const metric = [tok("[số liệu]", "placeholder", [], null, null, "metric")];
  assert.equal(validTokens(metric, SOURCES(), VARIANT({ value: { id: "b", text: "[số liệu]" }, placeholders: [{ token: "[số liệu]", key: "metric", label: "x" }] })), true);
});

test("F21: the confirmation state starts empty whatever the suggestion asks for", () => {
  const asked = VARIANT({ confirmations: [CONF, { ...CONF, id: "c2" }] });
  assert.equal(initialTicked(asked).size, 0);
  assert.equal(initialTicked(null).size, 0);
  assert.notEqual(initialTicked(asked), initialTicked(asked));
  const code = readFileSync(new URL("../../src/components/cv-studio/SuggestionDialog.jsx", import.meta.url), "utf8");
  assert.match(code, /useState\(initialTicked\)/);
});

test("planner: validated on a ready answer, kept on a refusal, never taken from anything else", () => {
  for (const planner of ["llm", "rules"]) assert.equal(readGenerateResult(READY({ planner }), TARGET).planner, planner);
  for (const planner of [undefined, null, "", "AI", "rule", 1, {}]) assert.equal(readGenerateResult(READY({ planner }), TARGET).status, "invalid", String(planner));
  assert.equal(readGenerateResult({ suggestion_status: "rejected", reason_code: "invalid_plan", planner: "rules" }, TARGET).planner, "rules");
  assert.equal(readGenerateResult({ suggestion_status: "rejected", reason_code: "invalid_plan", planner: "bogus" }, TARGET).planner, null);
  assert.equal(readGenerateResult({ suggestion_status: "rejected" }, TARGET).planner, null);
  assert.equal(readGenerateResult("x", TARGET).planner, null);
});

test("planner label: rules is never worded as AI, in vi and en, and the strings are exact", () => {
  assert.equal(plannerKey("rules"), "generate.planner.rules");
  assert.equal(plannerKey("llm"), "generate.planner.llm");
  assert.equal(plannerKey(null), null);
  assert.equal(plannerKey("x"), null);
  const vi = load("vi").generate;
  const en = load("en").generate;
  assert.equal(vi.planner.rules, "Gợi ý dựng theo luật từ lời của bạn");
  assert.equal(vi.planner.llm, "Gợi ý do AI chọn từ lời của bạn");
  assert.equal(en.planner.rules, "Assembled by rules from your own words");
  assert.equal(en.planner.llm, "AI picked these words from your own");
  assert.deepEqual(Object.keys(vi.planner), Object.keys(en.planner));
  // the planner of a suggestion can be rules, so no text shown for any suggestion may claim AI wrote it
  const AI = /\bAI\b/;
  for (const g of [vi, en]) {
    for (const k of ["intro", "summaryNote", "preview", "newBullet", "sourcesIntro", "sourcesTitle", "submit", "use"]) assert.doesNotMatch(g[k], AI, k);
    for (const k of Object.keys(g.status)) assert.doesNotMatch(g.status[k], AI, `status.${k}`);
    for (const k of Object.keys(g.reasons)) assert.doesNotMatch(g.reasons[k], AI, `reasons.${k}`);
  }
});

test("the planner label is shown in the generate preview and in the apply dialog, from the outcome and the pending state", () => {
  const read = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
  assert.match(read("components/cv-studio/GenerateBody.jsx"), /PlannerLabel/);
  assert.match(read("components/cv-studio/SuggestionDialog.jsx"), /PlannerLabel/);
  assert.match(read("components/cv-studio/PlannerLabel.jsx"), /plannerKey/);
  assert.match(read("hooks/useSuggestionFlow.js"), /pendingPlanner/);
  assert.match(read("pages/cv-studio/StudioDocumentPage.jsx"), /planner=\{flow\.pendingPlanner\}/);
  assert.match(read("hooks/useGenerateDialog.js"), /planner|outcome/);
});
