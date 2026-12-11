import assert from "node:assert/strict";
import { test } from "node:test";

const model = () => import("../../src/utils/resume-studio/hints-model.js");

const saved = () => ({
  basics: { summary: "Mình làm web." },
  experience: [{ id: "exp_1", bullets: [{ id: "b_1", text: "Tôi tham gia phát triển API" }, { id: "b_2", text: "Xây dựng API thanh toán" }] }],
  projects: [{ id: "prj_1", bullets: [{ id: "b_3", text: "Dự án quản lý kho" }] }],
  education: [{ id: "edu_1" }],
});
const msg = { vi: "Gợi ý", en: "Hint" };
const bullet = (code, bulletId = "b_1", itemId = "exp_1", section = "experience") => ({
  code, target: { section, item_id: itemId, bullet_id: bulletId, field: "text" }, message: msg, example: null,
});
const summary = (code) => ({
  code, target: { section: "basics", item_id: null, bullet_id: null, field: "summary" }, message: msg,
  example: { vi: "[Chức danh] với [số] năm", en: "[Job title] with [number] years" },
});
const item = (itemId = "prj_1", section = "projects") => ({
  code: "item_no_result", target: { section, item_id: itemId, bullet_id: null, field: "bullets" }, message: msg, example: null,
});
const answer = (hints, patch = {}) => ({ document_revision: 4, hints_version: "hints.v1|rules=rules.v5|skills=0123456789ab", hints, ...patch });

test("the body is {revision} and nothing else", async () => {
  const { hintsBody } = await model();
  assert.deepEqual(hintsBody({ revision: 3, uiLanguage: "vi", content: { a: 1 } }), { revision: 3 });
});

test("ten closed codes", async () => {
  const { HINT_CODES } = await model();
  assert.equal(HINT_CODES.length, 10);
  assert.equal(new Set(HINT_CODES).size, 10);
});

test("normalize keeps the known keys and drops the rest", async () => {
  const { normalizeHints } = await model();
  const raw = { ...bullet("bullet_weak_verb"), extra: "x", target: { section: "experience", item_id: "exp_1", bullet_id: "b_1", field: "text", note: "y" } };
  const out = normalizeHints(answer([raw], { leak: "z" }), saved());
  assert.equal(out.documentRevision, 4);
  assert.equal(out.hintsVersion, "hints.v1|rules=rules.v5|skills=0123456789ab");
  assert.deepEqual(out.hints, [{
    code: "bullet_weak_verb", target: { section: "experience", itemId: "exp_1", bulletId: "b_1", field: "text" }, message: msg, example: null,
  }]);
  assert.equal("leak" in out, false);
});

test("a malformed answer is a shape error", async () => {
  const { normalizeHints, HintsShapeError } = await model();
  for (const bad of [null, "x", [], {}, answer("no"), answer([], { document_revision: "4" }), answer([], { document_revision: 1.5 }), answer([], { hints_version: 7 })]) {
    assert.throws(() => normalizeHints(bad, saved()), HintsShapeError);
  }
  assert.equal(new HintsShapeError().code, "ai_bad_response");
});

test("a hint is dropped when its code, shape or strings are not allowed", async () => {
  const { normalizeHints } = await model();
  const long = "x".repeat(301);
  const bad = [
    { ...bullet("bullet_weak_verb"), code: "rewrite_this" },
    { ...bullet("bullet_weak_verb"), message: { vi: "chỉ vi" } },
    { ...bullet("bullet_weak_verb"), message: { vi: long, en: "ok" } },
    { ...bullet("bullet_weak_verb"), message: { vi: "", en: "ok" } },
    { ...bullet("bullet_weak_verb"), message: { vi: 1, en: "ok" } },
    { ...bullet("bullet_weak_verb"), target: null },
    { ...bullet("bullet_weak_verb"), field: undefined, target: { section: "experience", item_id: "exp_1", bullet_id: "b_1", field: "bullets" } },
    null, "x", 3,
  ];
  assert.deepEqual(normalizeHints(answer(bad), saved()).hints, []);
});

test("a target must exist in the saved document", async () => {
  const { normalizeHints } = await model();
  const gone = [
    bullet("bullet_weak_verb", "b_9"), bullet("bullet_weak_verb", "b_1", "exp_9"), bullet("bullet_weak_verb", "b_3", "exp_1"),
    bullet("bullet_weak_verb", "b_1", "exp_1", "education"), item("prj_9"), item("edu_1", "education"),
    { ...summary("summary_no_years"), target: { section: "basics", item_id: "x", bullet_id: null, field: "summary" } },
  ];
  assert.deepEqual(normalizeHints(answer(gone), saved()).hints, []);
  const ok = [bullet("bullet_too_long", "b_3", "prj_1", "projects"), item(), summary("summary_no_title")];
  assert.equal(normalizeHints(answer(ok), saved()).hints.length, 3);
});

test("a code only fits its own kind of target", async () => {
  const { normalizeHints } = await model();
  const mixed = [
    { ...bullet("item_no_result"), target: { section: "experience", item_id: "exp_1", bullet_id: "b_1", field: "text" } },
    { ...summary("bullet_first_person") },
    { ...item(), code: "summary_missing" },
    { ...bullet("summary_no_skills") },
  ];
  assert.deepEqual(normalizeHints(answer(mixed), saved()).hints, []);
});

test("example exists on the summary codes only and is two short strings", async () => {
  const { normalizeHints } = await model();
  const withExample = { ...bullet("bullet_weak_verb"), example: { vi: "[a]", en: "[b]" } };
  const badExample = { ...summary("summary_no_years"), example: { vi: "[a]" } };
  const out = normalizeHints(answer([withExample, badExample, summary("summary_missing")]), saved()).hints;
  assert.equal(out[0].example, null);
  assert.equal(out[1].example, null);
  assert.deepEqual(out[2].example, { vi: "[Chức danh] với [số] năm", en: "[Job title] with [number] years" });
});

test("duplicates are dropped and at most 250 hints are kept", async () => {
  const { normalizeHints } = await model();
  assert.equal(normalizeHints(answer([bullet("bullet_weak_verb"), bullet("bullet_weak_verb")]), saved()).hints.length, 1);
  const many = Array.from({ length: 300 }, () => summary("summary_no_title"));
  assert.ok(normalizeHints(answer(many), saved()).hints.length <= 250);
});

test("group by summary, item and bullet in answer order", async () => {
  const { normalizeHints, groupHints } = await model();
  const out = normalizeHints(answer([summary("summary_no_years"), bullet("bullet_first_person"), bullet("bullet_weak_verb"), bullet("bullet_too_long", "b_2"), item("prj_1")]), saved());
  const g = groupHints(out);
  assert.deepEqual(g.summary.map((h) => h.code), ["summary_no_years"]);
  assert.deepEqual(g.bullet("b_1").map((h) => h.code), ["bullet_first_person", "bullet_weak_verb"]);
  assert.deepEqual(g.bullet("b_2").map((h) => h.code), ["bullet_too_long"]);
  assert.deepEqual(g.bullet("b_3"), []);
  assert.deepEqual(g.item("prj_1").map((h) => h.code), ["item_no_result"]);
  assert.deepEqual(g.item("exp_1"), []);
});

test("staleFor: a bullet edited, removed or unchanged since the saved text", async () => {
  const { normalizeHints, staleFor } = await model();
  const base = saved();
  const out = normalizeHints(answer([bullet("bullet_weak_verb")]), base);
  const draft = structuredClone(base);
  assert.equal(staleFor(out, draft, "b_1"), false);
  draft.experience[0].bullets[0].text += " ";
  assert.equal(staleFor(out, draft, "b_1"), true);
  assert.equal(staleFor(out, draft, "b_2"), false);
  draft.experience[0].bullets.shift();
  assert.equal(staleFor(out, draft, "b_1"), true, "a removed bullet no longer matches");
  assert.equal(staleFor(out, base, "b_9"), true, "an unknown bullet is never shown as fresh");
});

test("the answer keeps the texts it was computed from, not a reference to the saved document", async () => {
  const { normalizeHints, staleFor } = await model();
  const base = saved();
  const original = structuredClone(base);
  const out = normalizeHints(answer([bullet("bullet_weak_verb")]), base);
  base.experience[0].bullets[0].text = "changed later in place";
  assert.equal(staleFor(out, base, "b_1"), true, "the draft differs from the text the hint was computed from");
  assert.equal(staleFor(out, original, "b_1"), false, "the old text is still the one the hint is about");
});

test("staleItem and staleSummary follow the texts the hint was computed from", async () => {
  const { normalizeHints, staleItem, staleSummary } = await model();
  const base = saved();
  const out = normalizeHints(answer([item("prj_1"), summary("summary_no_years")]), base);
  const draft = structuredClone(base);
  assert.equal(staleItem(out, draft, "projects", "prj_1"), false);
  assert.equal(staleSummary(out, draft), false);
  draft.projects[0].bullets[0].text = "Dự án khác";
  draft.basics.summary = "Mình làm web, 3 năm.";
  assert.equal(staleItem(out, draft, "projects", "prj_1"), true);
  assert.equal(staleSummary(out, draft), true);
  const added = structuredClone(base);
  added.projects[0].bullets.push({ id: "b_new", text: "mới" });
  assert.equal(staleItem(out, added, "projects", "prj_1"), true, "a new bullet changes the item");
});

test("textFor picks vi or en from the interface language", async () => {
  const { textFor } = await model();
  const m = { vi: "xin chào", en: "hello" };
  assert.equal(textFor(m, "vi"), "xin chào");
  assert.equal(textFor(m, "vi-VN"), "xin chào");
  assert.equal(textFor(m, "en"), "hello");
  assert.equal(textFor(m, "en-US"), "hello");
  assert.equal(textFor(m, undefined), "xin chào");
  assert.equal(textFor(null, "en"), "");
});

test("hintsEntry: hidden without the flag, features.hints, consent or after a 404", async () => {
  const { hintsEntry } = await model();
  const ok = { flag: true, capabilities: { features: { hints: true } }, consentGranted: true, contractOk: true, dirty: false, running: false, serverOff: false };
  assert.deepEqual(hintsEntry(ok), { show: true, enabled: true, reason: null });
  for (const patch of [{ flag: false }, { capabilities: { features: {} } }, { capabilities: undefined }, { consentGranted: false }, { consentGranted: undefined }, { serverOff: true }]) {
    assert.equal(hintsEntry({ ...ok, ...patch }).show, false, JSON.stringify(patch));
  }
  assert.deepEqual(hintsEntry({ ...ok, contractOk: false }), { show: true, enabled: false, reason: "contract" });
  assert.deepEqual(hintsEntry({ ...ok, dirty: true }), { show: true, enabled: false, reason: "dirty" });
  assert.deepEqual(hintsEntry({ ...ok, running: true }), { show: true, enabled: false, reason: "running" });
});

test("canStartHints: enabled entry, a document, a revision, no run in flight", async () => {
  const { canStartHints } = await model();
  const ok = { enabled: true, documentId: "d", revision: 1, busy: false };
  assert.equal(canStartHints(ok), true);
  assert.equal(canStartHints({ ...ok, revision: 0 }), true);
  for (const patch of [{ enabled: false }, { documentId: undefined }, { revision: null }, { busy: true }]) assert.equal(canStartHints({ ...ok, ...patch }), false);
});

test("hintsAnswerAction: drop a dead answer, report another revision, accept the current one", async () => {
  const { hintsAnswerAction } = await model();
  assert.equal(hintsAnswerAction({ live: false, revision: 3, answerRevision: 3 }), "drop");
  assert.equal(hintsAnswerAction({ live: true, revision: 3, answerRevision: 4 }), "changed");
  assert.equal(hintsAnswerAction({ live: true, revision: 3, answerRevision: 3 }), "accept");
});

test("views: what the editor shows for a bullet, an item and the summary", async () => {
  const { normalizeHints, hintViews } = await model();
  const base = saved();
  const out = normalizeHints(answer([summary("summary_no_title"), bullet("bullet_weak_verb"), item("prj_1")]), base);
  const draft = structuredClone(base);
  const v = hintViews(out, draft);
  assert.equal(v.bullet("b_1").hints.length, 1);
  assert.equal(v.bullet("b_1").stale, false);
  assert.equal(v.bullet("b_2"), null, "nothing to show for a bullet without hints");
  assert.equal(v.item("projects", "prj_1").hints.length, 1);
  assert.equal(v.summary.hints.length, 1);
  assert.equal(v.summary.stale, false);
  draft.experience[0].bullets[0].text = "đã sửa";
  assert.equal(hintViews(out, draft).bullet("b_1").stale, true);
  assert.equal(hintViews(null, draft), null);
});

test("putHintsState / ownHintsState: an answer never carries to another document (F9)", async () => {
  const { putHintsState, ownHintsState } = await model();
  const a = putHintsState({ documentId: null, result: null, error: null }, "doc_a", { result: { hints: [1] } });
  assert.deepEqual(ownHintsState(a, "doc_a").result, { hints: [1] });
  assert.equal(ownHintsState(a, "doc_b").result, null);
  assert.equal(ownHintsState(a, undefined).result, null);
  const b = putHintsState(a, "doc_b", { error: { code: "x" } });
  assert.equal(b.result, null);
  assert.equal(ownHintsState(b, "doc_a").error, null);
  assert.deepEqual(putHintsState(a, "doc_a", { error: { code: "y" } }).result, { hints: [1] });
});

test("useStudioHints keeps its state through the document-keyed helpers (F9)", async () => {
  const { readFileSync } = await import("node:fs");
  const hook = readFileSync(new URL("../../src/hooks/useStudioHints.js", import.meta.url), "utf8");
  assert.match(hook, /putHintsState\(prev, id, patch\)/);
  assert.match(hook, /ownHintsState\(state, documentId\)/);
  assert.doesNotMatch(hook, /state\.result/);
});
