import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FACT_SLOTS, MAX_FACTS, MAX_FACT_CHARS, SUMMARY_TARGET, bulletTarget, buildFacts, canSubmit, factProblems, generateBody, generateEntry,
  summaryOptionsEstimate,
} from "../../src/utils/resume-studio/generate-model.js";

test("buildFacts collapses whitespace, drops blanks, numbers the kept facts and ignores the 6th slot", () => {
  assert.deepEqual(FACT_SLOTS, ["what", "how", "result", "other", "other"]);
  assert.equal(MAX_FACTS, 5);
  assert.equal(MAX_FACT_CHARS, 500);
  const facts = buildFacts(["  Viết  API\n đăng nhập ", "", "   ", "Dùng FastAPI\t\t", "d", "e", "SIXTH"]);
  assert.deepEqual(facts, [
    { id: "fact_1", text: "Viết API đăng nhập" }, { id: "fact_2", text: "Dùng FastAPI" }, { id: "fact_3", text: "d" },
  ]);
  assert.equal(buildFacts(["a", "b", "c", "d", "e", "f"]).length, 5);
  assert.deepEqual(buildFacts([]), []);
  assert.deepEqual(buildFacts(undefined), []);
});

test("factProblems: length counts code points after collapsing", () => {
  assert.deepEqual(factProblems("😀".repeat(500), {}), []);
  assert.deepEqual(factProblems("😀".repeat(501), {}), ["too_long"]);
  assert.deepEqual(factProblems(`${"a ".repeat(250)}\n\n`.trim(), {}), []);
});

test("factProblems: control characters, email, phone, url, own name", () => {
  assert.deepEqual(factProblems("a\u0001b", {}), ["invalid_chars"]);
  assert.ok(factProblems("liên hệ a@example.com", {}).includes("email"));
  assert.ok(factProblems("gọi 0900 000 001", {}).includes("phone"));
  assert.ok(factProblems("gọi +84 900-000-001", {}).includes("phone"));
  assert.deepEqual(factProblems("giảm 30% trong 2 tuần", {}), []);
  assert.deepEqual(factProblems("tăng 120 đơn mỗi ngày trong 14 ngày", {}), []);
  for (const u of ["xem https://github.com/a/b", "http://x.vn", "www.example.com", "tại example.com"]) {
    assert.ok(factProblems(u, {}).includes("url"), u);
  }
  assert.deepEqual(factProblems("Dùng Node.js và Vue.js", {}), []);
  const opts = { fullName: "Nguyễn Văn Mẫu" };
  assert.ok(factProblems("nguyễn văn mẫu viết API", opts).includes("name"));
  assert.ok(factProblems("Nguyễn  Văn Mẫu", opts).includes("name"));
  assert.ok(factProblems("NGUYỄN VĂN MẪU".normalize("NFD"), opts).includes("name"));
  assert.deepEqual(factProblems("Văn viết API", opts), []);
  assert.deepEqual(factProblems("Mẫu", { fullName: "Mẫu" }), []);
  assert.deepEqual(factProblems("viết API", { fullName: null }), []);
});

const resume = (patch = {}) => ({
  basics: { full_name: "A B" },
  experience: [{ id: "e1", title: "Dev", bullets: [{ id: "b1", text: "x" }, { id: "b2", text: "y" }, { id: "b3", text: "z" }] }],
  projects: [{ id: "p1", name: "Shop", bullets: [] }], education: [{ id: "d1", degree: "BSc", major: null, school: null }, { id: "d2", degree: null, major: null, school: null }],
  skills: [{ id: "s1", group: "g", items: ["a"] }, { id: "s2", group: "h", items: ["b"] }], ...patch,
});

test("summaryOptionsEstimate counts the first 3 experience titles and the skill groups with a neutral (or no) label", () => {
  const skills = (...groups) => ({ ...resume(), skills: groups.map((g, i) => ({ id: `s${i}`, group: g, items: ["a"] })) });
  assert.equal(summaryOptionsEstimate(resume({ skills: [] })), 1); // title "Dev"; project names are not titles
  assert.equal(summaryOptionsEstimate(skills("Kỹ năng", "Frameworks")), 3);
  assert.equal(summaryOptionsEstimate(skills(null, "Đang học", "Currently learning", "Basic")), 2);
  assert.equal(summaryOptionsEstimate({ basics: {}, experience: [], projects: [{ id: "p", name: "Shop", bullets: [] }], education: [], skills: [] }), 0);
  const many = resume({ experience: Array.from({ length: 6 }, (_, i) => ({ id: `e${i}`, title: "T", bullets: [] })), skills: [] });
  assert.equal(summaryOptionsEstimate(many), 3);
  assert.equal(summaryOptionsEstimate(resume({ experience: [{ id: "e", title: "  ", bullets: [] }], skills: [{ id: "s", group: "Kỹ năng", items: [] }] })), 0);
  assert.equal(summaryOptionsEstimate(null), 0);
});

test("canSubmit: bullet needs 1+ fact; summary needs an option and sends no fact; problems block", () => {
  const saved = resume();
  assert.equal(canSubmit("bullet", [], saved), false);
  assert.equal(canSubmit("bullet", [{ id: "fact_1", text: "x" }], saved), true);
  assert.equal(canSubmit("bullet", [{ id: "fact_1", text: "a@b.co" }], saved), false);
  assert.equal(canSubmit("bullet", [{ id: "fact_1", text: "A B làm" }], saved), false);
  assert.equal(canSubmit("summary", [], saved), true);
  const bare = { basics: { full_name: null }, experience: [], projects: [], education: [], skills: [] };
  assert.equal(canSubmit("summary", [], bare), false);
  assert.equal(canSubmit("summary", [{ id: "fact_1", text: "x" }], saved), false); // the contract: a summary has no facts
  assert.equal(canSubmit("other", [{ id: "fact_1", text: "x" }], saved), false);
});

test("targets and generateBody have exact keys and stay within 16 KiB", () => {
  assert.deepEqual(bulletTarget("experience", "e1"), { section: "experience", item_id: "e1", bullet_id: null, field: "bullets" });
  assert.deepEqual(SUMMARY_TARGET, { section: "basics", item_id: null, bullet_id: null, field: "summary" });
  assert.throws(() => bulletTarget("skills", "s1"), TypeError);
  const facts = Array.from({ length: 5 }, (_, i) => ({ id: `fact_${i + 1}`, text: "😀".repeat(500) }));
  const body = generateBody({ revision: 4, task: "bullet", target: bulletTarget("projects", "p1"), facts, uiLanguage: "vi" });
  assert.deepEqual(Object.keys(body), ["revision", "task", "target", "user_facts", "ui_language"]);
  assert.equal(body.user_facts, facts);
  assert.ok(new TextEncoder().encode(JSON.stringify(body)).length <= 16384);
  assert.throws(() => generateBody({ revision: 4, task: "x", target: SUMMARY_TARGET, facts: [], uiLanguage: "vi" }), TypeError);
});

const base = {
  flag: true, capabilities: { features: { generate: true } }, consentGranted: true, contractOk: true, dirty: false, running: false, serverOff: false,
  task: "bullet", savedResume: resume(), itemRef: { section: "experience", itemId: "e1" },
};
test("generateEntry: hidden when off, then reasons in order", () => {
  for (const patch of [{ flag: false }, { capabilities: null }, { capabilities: { features: {} } }, { serverOff: true }]) {
    assert.equal(generateEntry({ ...base, ...patch }).show, false);
  }
  assert.deepEqual(generateEntry(base), { show: true, enabled: true, reason: null, hint: null });
  const reason = (patch) => generateEntry({ ...base, ...patch }).reason;
  assert.equal(reason({ consentGranted: false, contractOk: false, dirty: true }), "consent");
  assert.equal(reason({ contractOk: false, dirty: true }), "contract");
  assert.equal(reason({ dirty: true, itemRef: { section: "experience", itemId: "nope" } }), "dirty");
  assert.equal(reason({ itemRef: { section: "experience", itemId: "nope" } }), "unsaved_item");
  const full = resume({ experience: [{ id: "e1", title: "D", bullets: Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, text: "t" })) }] });
  assert.equal(reason({ savedResume: full }), "item_full");
  const sixty = resume({ experience: [{ id: "e1", title: "D", bullets: Array.from({ length: 19 }, (_, i) => ({ id: `b${i}`, text: "t" })) }],
    projects: [{ id: "p1", name: "P", bullets: Array.from({ length: 20 }, (_, i) => ({ id: `c${i}`, text: "t" })) }, { id: "p2", name: "Q", bullets: Array.from({ length: 20 }, (_, i) => ({ id: `d${i}`, text: "t" })) }, { id: "p3", name: "R", bullets: Array.from({ length: 2 }, (_, i) => ({ id: `f${i}`, text: "t" })) }] });
  assert.equal(reason({ savedResume: sixty }), "item_full");
  assert.equal(reason({ running: true }), "running");
});

test("generateEntry for a summary: no title or skill group keeps the button enabled with a no_sources hint", () => {
  const bare = { basics: { full_name: null }, experience: [], projects: [], education: [], skills: [] };
  const s = { ...base, task: "summary", itemRef: null };
  assert.deepEqual(generateEntry({ ...s, savedResume: bare }), { show: true, enabled: true, reason: null, hint: "no_sources" });
  assert.equal(generateEntry({ ...s, savedResume: bare, running: true }).reason, "running");
  assert.equal(generateEntry({ ...s, savedResume: bare, dirty: true }).reason, "dirty");
  assert.equal(generateEntry(s).hint, null);
});
