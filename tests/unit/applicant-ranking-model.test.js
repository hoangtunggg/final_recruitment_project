import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  buildRankingRows, evidenceLine, lacksRequiredSkills, requestErrorKey, requiredYears, rowErrorKey, summarizeSkills,
} from "../../src/components/employer/applicant-ranking/applicant-ranking-model.js";

/** Same cut as the scorer (ml-service/server.py skill_evidence): 60 characters on each side of the hit. */
const cut = (cv, word, from = 0) => {
  const at = cv.indexOf(word, from);
  return cv.slice(Math.max(0, at - 60), at + word.length + 60);
};

test("evidence keeps only the line that names the skill", () => {
  const cv = "Huấn luyện mạng tích chập phân loại biển báo và phân tích các lớp hay bị nhầm lẫn\nCông nghệ: PyTorch, OpenCV, Deep Learning, Python\nHọc vấn\nĐại học Khoa học Tự nhiên";
  assert.equal(evidenceLine(cut(cv, "Deep Learning"), "Deep Learning"), "Công nghệ: PyTorch, OpenCV, Deep Learning, Python");
});

test("half words at the cut are dropped and marked", () => {
  const right = "Bùi Mai Châu\nFresher Machine Learning Engineer: Python, scikit-learn, Pandas, bài toán dự đoán rời bỏ dịch vụ";
  assert.equal(evidenceLine(cut(right, "Machine Learning"), "Machine Learning"), "Fresher Machine Learning Engineer: Python, scikit-learn, Pandas, bài toán dự đoán…");
  const left = "Phụ trách xây dựng và vận hành đường ống dữ liệu theo lô mỗi ngày cho khối bán lẻ bằng Python";
  assert.equal(evidenceLine(cut(left, "Python"), "Python"), "…đường ống dữ liệu theo lô mỗi ngày cho khối bán lẻ bằng Python");
});

test("a skill is not found inside another word, and another spelling still gives its line", () => {
  assert.equal(evidenceLine("Khai thác dữ liệu\nỨng dụng AI trong ngân hàng", "AI"), "Ứng dụng AI trong ngân hàng");
  const cv = `${"x".repeat(30)}\n${"y".repeat(40)}\nBackend NodeJS và Express`;
  assert.equal(evidenceLine(cut(cv, "NodeJS"), "Node.js"), "Backend NodeJS và Express");
  assert.equal(evidenceLine(null, "SQL"), "");
  assert.equal(evidenceLine("Dùng C++ mỗi ngày", "C++"), "Dùng C++ mỗi ngày");
});

test("skills are split by what the CV shows, required first", () => {
  const summary = summarizeSkills({
    required: [{ requirement: "SQL", status: "unverified" }, { requirement: "Python", status: "matched", evidence: "Python 3" }],
    unspecified: [{ requirement: "AI", status: "matched", evidence: "AI" }, { requirement: "Kafka", status: "partial", evidence: "đang học Kafka" }],
  });
  assert.equal(summary.total, 4);
  assert.deepEqual(summary.found.map((skill) => [skill.name, skill.required]), [["Python", true], ["AI", false]]);
  assert.deepEqual(summary.partial.map((skill) => skill.name), ["Kafka"]);
  assert.deepEqual(summary.missing.map((skill) => skill.name), ["SQL"]);
  assert.deepEqual(summarizeSkills(null), { total: 0, found: [], partial: [], missing: [] });
});

test("rows: best score first, live status from the page, withdrawn left out, unscored last without a rank", () => {
  const applicants = [{ id: "a", status: "pending" }, { id: "b", status: "shortlisted" }, { id: "c", status: "withdrawn" }];
  const rows = buildRankingRows([
    { applicationId: "x", applicantName: "X", error: "Matching busy; please retry shortly" },
    { applicationId: "a", applicantName: "A", data: { overallScore: 40 } },
    { applicationId: "c", applicantName: "C", data: { overallScore: 99 } },
    { applicationId: "b", applicantName: "B", data: { overallScore: 70.5 } },
  ], applicants);
  assert.deepEqual(rows.map((row) => [row.id, row.rank, row.applicant?.status]), [["b", 1, "shortlisted"], ["a", 2, "pending"], ["x", undefined, undefined]]);
  assert.equal(rows[2].errorKey, "busy");
  assert.deepEqual(buildRankingRows(undefined, undefined), []);
});

test("fractions of a point never decide a rank: skills found do, and full ties share the rank", () => {
  const skills = (count) => Array.from({ length: count }, (_, i) => ({ requirement: `S${i}`, status: "matched", evidence: `S${i}` }));
  const row = (id, overallScore, count) => ({ applicationId: id, applicantName: id, data: { overallScore, unspecified: skills(count) } });
  const rows = buildRankingRows([row("a", 56.2, 2), row("b", 55.6, 4), row("c", 55.9, 2), row("d", 40, 5)], []);
  assert.deepEqual(rows.map(({ id, rank, score }) => [id, rank, score]), [["b", 1, 56], ["a", 2, 56], ["c", 2, 56], ["d", 4, 40]]);
});

test("experience and the missing-skills note show only when the job gives grounds for them", () => {
  assert.equal(requiredYears({ experience: { reason: "No explicit years requirement" } }), null);
  assert.equal(requiredYears({ experience: { requiredYears: 5, statedYears: 50 } }), 5);
  assert.equal(lacksRequiredSkills([]), false);
  assert.equal(lacksRequiredSkills([{ result: { required: [] } }]), true);
  assert.equal(lacksRequiredSkills([{ result: { required: [{}] } }]), false);
});

test("every error maps to a text that exists in both languages, and both languages have the same keys", () => {
  assert.equal(rowErrorKey("CV unreadable. Upload a text-based PDF or DOCX; scanned images require OCR."), "unreadable");
  assert.equal(rowErrorKey("Inference queue is full; retry later"), "busy");
  assert.equal(rowErrorKey("CV unavailable"), "missing");
  assert.equal(rowErrorKey(undefined), "generic");
  assert.equal(requestErrorKey({ response: { status: 503 } }), "unavailable");
  assert.equal(requestErrorKey(new Error("Network Error")), "generic");
  const keys = (value, path = "") => Object.entries(value).flatMap(([key, item]) => (typeof item === "object" ? keys(item, `${path}${key}.`) : [path + key]));
  const [vi, en] = ["vi", "en"].map((lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/employer.json`, import.meta.url), "utf8")).ranking);
  assert.deepEqual(keys(vi), keys(en));
  for (const key of ["unreadable", "busy", "missing", "generic"]) assert.ok(vi.rowError[key]);
  for (const key of ["busy", "unavailable", "notFound", "generic"]) assert.ok(vi.error[key]);
});
