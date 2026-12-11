import assert from "node:assert/strict";
import { test } from "node:test";
import { diffView, isUnchanged, unusedFacts } from "../../src/utils/resume-studio/generate-diff.js";
import { SOURCES, TOKENS } from "./fixtures/generate-v3.js";

const states = (words) => words.map((w) => [w.text, w.state]);

test("sourcesView: words of the whole quote are kept, replaced (verb range) or dropped", () => {
  const { sourcesView } = diffView(TOKENS(), SOURCES());
  assert.equal(sourcesView.length, 1);
  assert.equal(sourcesView[0].ref, "f1");
  assert.deepEqual(states(sourcesView[0].words), [
    ["Tôi", "dropped"], ["đã", "dropped"], ["làm", "replaced"], ["API", "kept"], ["đăng", "kept"], ["nhập", "kept"], ["bằng", "kept"], ["FastAPI", "kept"],
  ]);
});

test("resultView: verb is changed (with the replaced word), source kept, joiner added, placeholder keyed", () => {
  const { resultView } = diffView(TOKENS(), SOURCES());
  assert.deepEqual(states(resultView), [
    ["Xây dựng", "changed"], ["API", "kept"], ["đăng", "kept"], ["nhập", "kept"], ["bằng", "kept"], ["FastAPI", "kept"], [";", "added"], ["[kết quả]", "placeholder"],
  ]);
  assert.equal(resultView[0].from, "làm");
  assert.equal(resultView.at(-1).key, "result");
  assert.equal(resultView[1].gap, " "); // the whitespace-only joiner is not a word, it is the gap
  assert.equal(resultView[6].gap, ""); // "; " keeps the text glued to the previous word
  assert.equal(resultView[7].gap, " ");
});

test("the words of the result, with their gaps, give the variant text back", () => {
  const text = diffView(TOKENS(), SOURCES()).resultView.map((w) => w.gap + w.text).join("");
  assert.equal(text, TOKENS().map((t) => t.text).join("").trim());
});

test("computed years and a dates source", () => {
  const sources = [
    { ref: "c1", kind: "title", fact_id: null, target: { section: "experience", item_id: "e1", bullet_id: null, field: "title" }, quote: "Backend Developer", segments: [1] },
    { ref: "c2", kind: "dates", fact_id: null, target: { section: "experience", item_id: "e1", bullet_id: null, field: "dates" }, quote: "2020-01 – 2022-03", segments: [1] },
  ];
  const tokens = [
    { text: "Backend Developer", origin: "source", refs: ["c1"], start: 0, end: 17, rule: null },
    { text: " với ", origin: "allowlist", refs: [], start: null, end: null, rule: "frame:title_years" },
    { text: "2", origin: "computed", refs: ["c2"], start: null, end: null, rule: null },
    { text: " năm kinh nghiệm", origin: "allowlist", refs: [], start: null, end: null, rule: "frame:title_years" },
  ];
  const { sourcesView, resultView } = diffView(tokens, sources);
  assert.ok(sourcesView[1].words.every((w) => w.state === "kept"));
  assert.deepEqual(states(resultView), [["Backend", "kept"], ["Developer", "kept"], ["với", "added"], ["2", "computed"], ["năm kinh nghiệm", "added"]]);
  assert.deepEqual(resultView[3].refs, ["c2"]);
});

test("a source used in no token is entirely dropped; bad input gives empty views", () => {
  const out = diffView([], SOURCES());
  assert.ok(out.sourcesView[0].words.every((w) => w.state === "dropped"));
  assert.deepEqual(diffView(null, null), { sourcesView: [], resultView: [] });
});

test("unusedFacts lists the numbers of facts no source uses", () => {
  const facts = [{ id: "fact_1", text: "a" }, { id: "fact_2", text: "b" }, { id: "fact_3", text: "c" }];
  assert.deepEqual(unusedFacts(facts, SOURCES()), [2, 3]);
  assert.deepEqual(unusedFacts([], SOURCES()), []);
  assert.deepEqual(unusedFacts(undefined, SOURCES()), []);
});

test("isUnchanged: only when nothing is dropped, changed or added", () => {
  assert.equal(isUnchanged(diffView(TOKENS(), SOURCES())), false);
  const quote = [{ ...SOURCES()[0], quote: "API FastAPI" }];
  const same = [{ text: "API FastAPI", origin: "source", refs: ["f1"], start: 0, end: 11, rule: null }];
  assert.equal(isUnchanged(diffView(same, quote)), true);
});
