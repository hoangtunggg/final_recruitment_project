import assert from "node:assert/strict";
import test from "node:test";
import { rankRecommendedJobs } from "../../src/components/dashboard/candidate-dashboard-insights.js";
import { addSkills, MAX_CANDIDATE_SKILLS, profilePayloadWithSkills } from "../../src/components/dashboard/candidate-skills-model.js";

const job = (id, fields = {}) => ({ id, title: "", skills: "", description: "", createdAt: "2026-12-01T00:00:00Z", ...fields });
const ids = (jobs) => jobs.map((item) => item.id);
const matches = (skill, fields) => rankRecommendedJobs([job("x", fields)], [skill]).length === 1;

test("only jobs matching a skill are kept: most matches first, ties newest first", () => {
  const jobs = [
    job("none", { skills: "Figma" }),
    job("old", { skills: "SQL", createdAt: "2026-11-01T00:00:00Z" }),
    job("new", { skills: "SQL", createdAt: "2026-12-10T00:00:00Z" }),
    job("both", { skills: "SQL, Java", createdAt: "2026-10-01T00:00:00Z" }),
  ];
  const ranked = rankRecommendedJobs(jobs, ["Java", "SQL"]);
  assert.deepEqual(ids(ranked), ["both", "new", "old"]);
  assert.deepEqual(ranked[0].matchedSkills, ["Java", "SQL"]);
  assert.deepEqual(rankRecommendedJobs(jobs, ["Rust"]), []);
});

test("skills match whole words", () => {
  assert.equal(matches("Java", { skills: "JavaScript" }), false);
  assert.equal(matches("java", { title: "Senior JAVA Developer" }), true);
  assert.equal(matches("React", { skills: "ReactJS" }), true);
  assert.equal(matches("ReactJS", { skills: "React" }), true);
  assert.equal(matches("NextJS", { description: "Take the next step" }), false);
  assert.equal(matches("Node.js", { skills: "NodeJS" }), true);
  assert.equal(matches("C++", { skills: "C++, Qt" }), true);
  assert.equal(matches("Kiểm thử", { description: "kinh nghiem kiem thu phan mem" }), true);
});

test("one or two letter skills count in title and skills only, and C is not C# or C++", () => {
  assert.equal(matches("C", { skills: "C#, C++" }), false);
  assert.equal(matches("C", { skills: "C, Linux" }), true);
  assert.equal(matches("Go", { description: "ready to go to market" }), false);
  assert.equal(matches("Go", { title: "Backend Engineer (Go)" }), true);
});

test("limits: 20 recommendations; without skills only the 6 newest jobs and no matches", () => {
  const jobs = Array.from({ length: 30 }, (_, i) => job(i, { skills: "SQL", createdAt: new Date(2026, 0, i + 1).toISOString() }));
  assert.equal(rankRecommendedJobs(jobs, ["SQL"]).length, 20);
  const latest = rankRecommendedJobs(jobs, []);
  assert.deepEqual(ids(latest), [29, 28, 27, 26, 25, 24]);
  assert.equal(latest[0].matchedSkills, undefined);
  assert.deepEqual(rankRecommendedJobs(undefined, ["SQL"]), []);
});

test("saving skills sends every other stored profile field back, because the PUT replaces the row", () => {
  const stored = {
    phone: "0900000000", profilePicture: "p.png", experience: [{ company: "A" }], education: [{ school: "B" }], bio: "Hi",
    location: "Hà Nội", website: "w", linkedin: "l", github: "g", employerDetails: { size: 5 },
  };
  const payload = profilePayloadWithSkills({ ...stored, id: "u1", email: "a@b.c", role: "jobseeker", skills: ["Old"] }, ["Java"]);
  assert.deepEqual(payload, { ...stored, skills: ["Java"] });
  assert.deepEqual(profilePayloadWithSkills({ phone: null }, []), { skills: [] });
});

test("addSkills splits commas, trims, skips duplicates and stops at the limit", () => {
  assert.deepEqual(addSkills(["Java"], " java , React,, SQL "), ["Java", "React", "SQL"]);
  const many = Array.from({ length: MAX_CANDIDATE_SKILLS + 5 }, (_, i) => `s${i}`).join(",");
  assert.equal(addSkills([], many).length, MAX_CANDIDATE_SKILLS);
});
