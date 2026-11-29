const test = require("node:test");
const assert = require("node:assert");
const {
  MAX_ANSWERS, sanitizeAnswers, sanitizeDuration, sanitizeEndReason, parseReport,
} = require("../src/history-answers");

const good = (turn, extra = {}) => ({
  turn_number: turn, question: `Q${turn}`, answer: `A${turn}`, answer_source: "text", turn_score: 7.5, ...extra,
});

test("sanitizeAnswers keeps valid answers ordered by turn number", () => {
  const out = sanitizeAnswers([good(2), good(1, { answer_source: "voice", turn_score: 0 })]);
  assert.deepEqual(out.map((a) => a.turn_number), [1, 2]);
  assert.deepEqual(out[0], { turn_number: 1, question: "Q1", answer: "A1", answer_source: "voice", turn_score: 0 });
});

test("sanitizeAnswers returns [] for anything that is not an array", () => {
  for (const raw of [undefined, null, "x", 5, {}, { 0: good(1) }]) assert.deepEqual(sanitizeAnswers(raw), []);
});

test("sanitizeAnswers drops items without a usable turn number or answer", () => {
  const out = sanitizeAnswers([
    null, "x", [], good(0), good(-1), good(1.5), good("2"), good(3, { answer: "" }), good(4, { answer: "   " }),
    good(5, { answer: 42 }), good(6),
  ]);
  assert.deepEqual(out.map((a) => a.turn_number), [6]);
});

test("sanitizeAnswers clips long strings instead of dropping the answer", () => {
  const [item] = sanitizeAnswers([good(1, { question: "q".repeat(5000), answer: "a".repeat(9000) })]);
  assert.equal(item.question.length, 2000);
  assert.equal(item.answer.length, 4000);
});

test("sanitizeAnswers nulls a bad optional field but keeps the answer", () => {
  const out = sanitizeAnswers([
    good(1, { turn_score: 10.5 }), good(2, { turn_score: -1 }), good(3, { turn_score: "7" }),
    good(4, { answer_source: "telepathy" }), good(5, { question: 7 }), good(6, { question: "" }),
  ]);
  assert.equal(out.length, 6);
  assert.deepEqual(out.map((a) => a.turn_score), [null, null, null, 7.5, 7.5, 7.5]);
  assert.equal(out[3].answer_source, null);
  assert.equal(out[4].question, null);
  assert.equal(out[5].question, null);
  assert.equal(sanitizeAnswers([good(1, { turn_score: 10 })])[0].turn_score, 10);
});

test("sanitizeAnswers dedups by turn number, last one wins", () => {
  const out = sanitizeAnswers([good(1, { answer: "first" }), good(2), good(1, { answer: "second" })]);
  assert.equal(out.length, 2);
  assert.equal(out[0].answer, "second");
});

test("sanitizeAnswers caps the list", () => {
  const many = Array.from({ length: MAX_ANSWERS + 40 }, (_, index) => good(index + 1));
  const out = sanitizeAnswers(many);
  assert.equal(out.length, MAX_ANSWERS);
  assert.equal(out.at(-1).turn_number, MAX_ANSWERS);
});

test("sanitizeDuration and sanitizeEndReason never let an odd value reach the INSERT", () => {
  assert.equal(sanitizeDuration(754), 754);
  assert.equal(sanitizeDuration(0), 0);
  for (const bad of [-1, 12.5, "90", null, undefined, NaN, 10 ** 9]) assert.equal(sanitizeDuration(bad), null);
  assert.equal(sanitizeEndReason("candidate_ended"), "candidate_ended");
  assert.equal(sanitizeEndReason("x".repeat(100)).length, 64);
  for (const bad of ["", null, undefined, 5, {}]) assert.equal(sanitizeEndReason(bad), null);
});

test("parseReport returns the report object, or null for anything else", () => {
  assert.deepEqual(parseReport('{"overall":{"score":7.5}}'), { overall: { score: 7.5 } });
  for (const bad of ["", "not json", "null", "[1]", "7", '"text"', undefined]) assert.equal(parseReport(bad), null);
});

test("NUL characters are removed (Postgres rejects them and the whole save would roll back)", () => {
  const [row] = sanitizeAnswers([{ turn_number: 1, question: "Q\u0000?", answer: "a\u0000b" }]);
  assert.equal(row.question, "Q?");
  assert.equal(row.answer, "ab");
  assert.deepEqual(parseReport(JSON.stringify({ overall: { summary: "x\u0000y" } })), { overall: { summary: "xy" } });
});
