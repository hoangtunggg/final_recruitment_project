import assert from "node:assert/strict";
import { test } from "node:test";
import { factProblems, generateRequest, summarySourceEstimate, generateEntry, bulletTarget, SUMMARY_TARGET } from "../../src/utils/resume-studio/generate-model.js";
import { factProblems as direct } from "../../src/utils/resume-studio/fact-checks.js";

const CLEAN = [
  "Xây dựng backend bằng ASP.NET Core", "Dùng Socket.IO cho chat realtime", "Dùng Node.js và Vue.js", "Dùng Next.js, Three.js và Chart.js",
  "Doanh thu đạt 500.000.000 đồng", "Xử lý 100.000.000 bản ghi", "Tăng 1.000.000.000 lượt xem", "Giai đoạn 2019-2020-2021", "Giai đoạn 2019 - 2020 - 2021",
  "Phục vụ 12.345 người dùng", "Giảm 30% chi phí trong 12 tháng", "Dùng .NET 8 và C#", "Cải thiện 12345678 dòng log",
];
const BLOCKED = [
  ["liên hệ a@example.com", "email"], ["gọi 0912 345 678", "phone"], ["gọi +84 912 345 678", "phone"], ["gọi (415) 555-1234", "phone"],
  ["số 090.123.4567", "phone"], ["số 090.123.456", "phone"], ["mã 123456789", "phone"], ["xem https://x.io/abc", "url"], ["xem www.mysite.dev", "url"],
  ["code ở github.com/user", "url"], ["blog.example.vn", "url"], ["xem example.net/path", "url"], ["tại myname.io/cv", "url"], ["http://localhost", "url"],
];

test("table: dotted tech names, money and year ranges are clean", () => {
  for (const text of CLEAN) assert.deepEqual(factProblems(text, {}), [], text);
});

test("table: real emails, phones and urls are still blocked", () => {
  for (const [text, problem] of BLOCKED) assert.ok(factProblems(text, {}).includes(problem), text);
});

test("own name still blocked and the check module is the one generate-model re-exports", () => {
  assert.deepEqual(factProblems("Nguyễn Văn Mẫu viết API", { fullName: "Nguyễn Văn Mẫu" }), ["name"]);
  assert.equal(direct, factProblems);
});

test("phone threshold: 9 digits block, 8 do not", () => {
  assert.ok(factProblems("mã 0912 345 67", {}).includes("phone"));
  assert.deepEqual(factProblems("mã 0912 3456", {}), []);
});

const thin = { basics: { full_name: "A B" }, experience: [], projects: [], education: [], skills: [] };
const one = { ...thin, experience: [{ id: "e1", title: "Dev", bullets: [] }] };
const group = (id, items) => ({ id, group: id, items });

test("estimate counts the first 2 skill groups that have items, like the AI", () => {
  const est = (skills) => summarySourceEstimate({ ...thin, skills }, 0);
  assert.equal(est([group("a", ["x"]), group("b", ["y"])]), 2);
  assert.equal(est([group("a", []), group("b", ["y"])]), 1);
  assert.equal(est([group("a", []), group("b", []), group("c", ["z"])]), 0);
  assert.equal(est([group("a", ["x"]), group("b", ["y"]), group("c", ["z"])]), 2);
});

test("generateRequest: summary counts facts + CV sources, nothing is built below 2", () => {
  const f = (n) => Array.from({ length: n }, (_, i) => ({ id: `fact_${i + 1}`, text: "đã làm" }));
  const req = (resume, facts, task = "summary") => generateRequest({ task, facts, resume, itemRef: { section: "experience", itemId: "e1" } });
  assert.equal(req(thin, f(0)), null);
  assert.equal(req(thin, f(1)), null);
  assert.deepEqual(req(thin, f(2)), { task: "summary", target: SUMMARY_TARGET, facts: f(2) });
  assert.equal(req(one, f(0)), null);
  assert.ok(req(one, f(1)));
  assert.deepEqual(req(one, f(1), "bullet"), { task: "bullet", target: bulletTarget("experience", "e1"), facts: f(1) });
  assert.equal(req(one, f(0), "bullet"), null);
  assert.equal(req(one, [{ id: "fact_1", text: "a@b.co" }], "bullet"), null);
  assert.equal(req(thin, [{ id: "fact_1", text: "A B làm" }, ...f(2).slice(1)]), null);
  assert.equal(req(one, f(6)), null);
});

test("generateEntry: bullet exists in experience and projects only", () => {
  const entry = (section) => generateEntry({ flag: true, capabilities: { features: { generate: true } }, consentGranted: true, contractOk: true, dirty: false, running: false, serverOff: false, task: "bullet", savedResume: one, itemRef: { section, itemId: "e1" } });
  assert.equal(entry("experience").show, true);
  for (const section of ["education", "skills", "certifications", "basics"]) assert.equal(entry(section).show, false, section);
});
