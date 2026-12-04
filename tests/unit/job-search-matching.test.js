// Unit tests for the home job search matching and the company initials fallback: `npm run test:unit`.
import assert from "node:assert/strict";
import test from "node:test";
import { companyInitials } from "../../src/components/common/company-initials.js";
import {
  canonicalCity, containsTerm, fold, jobFields, matchesKeywords, matchesLocation, queryTokens, relevanceScore,
} from "../../src/pages/public/home/job-search-matching.js";

const job = (overrides) => ({
  title: "", skills: "", company: "", description: "", requirements: "", location: "", ...overrides,
});

test("fold strips Vietnamese accents and đ", () => {
  assert.equal(fold("  Đà   Nẵng "), "da nang");
  assert.equal(fold("Hồ Chí Minh"), "ho chi minh");
});

test("words match on boundaries; symbol tokens match as substrings", () => {
  assert.equal(containsTerm("javascript developer", "java"), false);
  assert.equal(containsTerm("senior java (spring)", "java"), true);
  assert.equal(containsTerm("google cloud", "go"), false);
  assert.equal(containsTerm("node.js, react", "node"), true);
  assert.equal(containsTerm("asp.net core", ".net"), true);
  assert.equal(containsTerm("c#, sql", "c#"), true);
});

test("query tokens: accent-free, filler words dropped", () => {
  assert.deepEqual(queryTokens("Việc làm React ở Hà Nội"), ["react", "ha", "noi"]);
  assert.deepEqual(queryTokens("  "), []);
});

test("every query word must match, in any order", () => {
  const fields = jobFields(job({ title: "Senior React Developer", skills: "React, TypeScript" }));
  assert.ok(relevanceScore(fields, queryTokens("react senior")) > 0);
  assert.equal(relevanceScore(fields, queryTokens("react java")), 0);
});

test("level words match the experience field", () => {
  const fields = jobFields(job({ title: "Java Developer", experience: "Senior Level" }));
  assert.ok(relevanceScore(fields, queryTokens("senior java")) > 0);
});

test("a city typed in the keyword box matches the job location", () => {
  const fields = jobFields(job({ title: "React Developer", location: "Hà Nội" }));
  assert.ok(relevanceScore(fields, queryTokens("react hà nội")) > 0);
  assert.equal(relevanceScore(fields, queryTokens("react da nang")), 0);
});

test("title matches rank above description-only matches", () => {
  const inTitle = jobFields(job({ title: "DevOps Engineer" }));
  const inBody = jobFields(job({ title: "Backend Developer", description: "work with our devops team" }));
  const tokens = queryTokens("devops");
  assert.ok(relevanceScore(inTitle, tokens) > relevanceScore(inBody, tokens));
  assert.ok(relevanceScore(inBody, tokens) > 0);
});

test("city aliases resolve to one city", () => {
  for (const alias of ["HCM", "TP.HCM", "tp hcm", "Sài Gòn", "Hồ Chí Minh", "ho chi minh"]) {
    assert.equal(canonicalCity(alias), "ho chi minh", alias);
  }
  assert.equal(canonicalCity("Hà Nội"), "ha noi");
  assert.equal(canonicalCity("hn"), "ha noi");
  assert.equal(canonicalCity("Bình Dương"), null);
});

test("location filter compares cities, else folded text", () => {
  assert.equal(matchesLocation("Hồ Chí Minh", "HCM"), true);
  assert.equal(matchesLocation("Hồ Chí Minh", "ha noi"), false);
  assert.equal(matchesLocation("Tầng 5, Quận 1, TP. Hồ Chí Minh", "sai gon"), true);
  assert.equal(matchesLocation("Bình Dương", "binh duong"), true);
  assert.equal(matchesLocation("Hà Nội", ""), true);
});

test("categories look at title and skills only, as whole words", () => {
  const backend = ["java", "api", "node"];
  const frontendJob = jobFields(job({ title: "Frontend Developer", skills: "JavaScript, React", description: "call REST api" }));
  assert.equal(matchesKeywords(frontendJob, backend), false);
  const javaJob = jobFields(job({ title: "Java Developer", skills: "Spring" }));
  assert.equal(matchesKeywords(javaJob, backend), true);
});

test("company initials skip legal words and use bracketed abbreviations", () => {
  assert.equal(companyInitials("Công ty Công nghệ Minh Triết"), "MT");
  assert.equal(companyInitials("Công ty Hệ thống thông tin Việt Tín Tech"), "VT");
  assert.equal(companyInitials("CÔNG TY TNHH NEXLAB IT SOLUTIONS"), "NI");
  assert.equal(companyInitials("Ngân hàng TMCP Thịnh vượng và Phát triển (PGBank)"), "PG");
  assert.equal(companyInitials("SHS | Chứng khoán Sài Gòn - Hà Nội"), "SHS");
  assert.equal(companyInitials("F88"), "F88");
  assert.equal(companyInitials("Katalon"), "K");
  assert.equal(companyInitials("CÔNG TY TNHH"), "CT");
  assert.equal(companyInitials(""), "?");
});
