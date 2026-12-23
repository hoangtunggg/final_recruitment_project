import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { factRows, quoteText } from "../../src/components/candidate/match-evidence-model.js";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const match = (lang) => JSON.parse(read(`i18n/locales/${lang}/candidate.json`)).match;
const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const keys = (result) => factRows(result).map((row) => row.key);

test("a job that states nothing is not shown as a gap in the CV", () => {
  assert.deepEqual(keys({
    experience: { status: "unverified", reason: "No explicit years requirement" },
    seniority: { status: "unverified", reason: "No structured seniority" },
    education: { status: "unverified", reason: "No explicit education requirement" },
  }), ["yearsNotStated", "notCompared", "notCompared"]);
});

test("a stated requirement the CV does not show", () => {
  const rows = factRows({
    experience: { status: "unverified", requiredYears: 3, evidence: null },
    seniority: { status: "unverified", requirement: "senior", evidence: null },
    education: { status: "unverified", requirement: "Đại học", evidence: null },
  });
  assert.deepEqual(rows.map((row) => row.key), ["yearsMissing", "levelMissing", "educationMissing"]);
  assert.equal(rows[0].values.years, 3);
  assert.equal(rows[2].values.requirement, "Đại học");
});

test("years are quoted, never judged: the scorer reads 0,5 năm as 5 years", () => {
  const [row] = factRows({ experience: { status: "matched", requiredYears: 3, statedYears: 5, evidence: "sư dữ liệu với 0,5 năm kinh nghiệm thực t" } });
  assert.equal(row.key, "yearsQuoted");
  assert.match(row.quote, /0,5 năm/);
});

test("seniority and education found in the CV", () => {
  assert.deepEqual(keys({ seniority: { status: "matched", evidence: "a" }, education: { status: "matched", requirement: "x", evidence: "x" } }), ["levelMatched", "educationMatched"]);
  assert.deepEqual(keys({ seniority: { status: "partial", evidence: "a" } }), ["levelPartial"]);
  assert.deepEqual(factRows(null), []);
});

test("quotes drop half words and line breaks", () => {
  assert.equal(quoteText("inh nghiệm\n3 năm làm vi"), "…nghiệm 3 năm làm…");
  assert.equal(quoteText(null), "");
});

test("every match.* key the panel uses exists in vi and en, and none is left over", () => {
  const source = read("components/candidate/MatchEvidence.jsx") + read("components/candidate/JobMatchAnalysis.jsx");
  const used = [...source.matchAll(/t\("match\.([A-Za-z.]+)"/g)].map((m) => m[1]);
  const facts = ["yearsNotStated", "notCompared", "yearsQuoted", "yearsMissing", "levelMatched", "levelPartial", "levelMissing", "educationMatched", "educationMissing"].map((k) => `facts.${k}`);
  const all = [...used, ...facts, "skillStatus.partial", "skillStatus.contradicted", "experience", "seniority", "education"];
  assert.deepEqual(flat(match("vi")).sort(), flat(match("en")).sort());
  assert.deepEqual([...new Set(all)].sort(), flat(match("vi")).sort());
});

test("the panel prints no English text of the scorer", () => {
  assert.doesNotMatch(read("components/candidate/MatchEvidence.jsx"), /result\.(recommendations|limitations)/);
});
