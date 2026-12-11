// Which field makes a CV invalid (path -> section / item / field) and the title rule. Paths carry no CV content.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { invalidFieldRef, isTitleValid } from "../../src/utils/resume-studio/invalid-field.js";
import { validateResume } from "../../src/utils/resume-studio/validate-resume.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const base = () => JSON.parse(readFileSync(file, "utf8")).resumes.base;

test("paths map to section, 1-based item and field", () => {
  assert.deepEqual(invalidFieldRef("basics.headline"), { section: "basics", item: null, field: "headline" });
  assert.deepEqual(invalidFieldRef("experience[1].start_date"), { section: "experience", item: 2, field: "start_date" });
  assert.deepEqual(invalidFieldRef("experience[0].bullets[3].text"), { section: "experience", item: 1, field: "bullets" });
  assert.deepEqual(invalidFieldRef("basics.links[0].url"), { section: "basics", item: null, field: "links" });
  assert.deepEqual(invalidFieldRef("skills[2].items[0]"), { section: "skills", item: 3, field: "items" });
  assert.deepEqual(invalidFieldRef("language"), { section: null, item: null, field: "language" });
  assert.equal(invalidFieldRef(""), null);
  assert.equal(invalidFieldRef(undefined), null);
});

test("a real invalid resume points at the field", () => {
  const r = structuredClone(base());
  r.experience[0].start_date = "2020/01";
  assert.deepEqual(invalidFieldRef(validateResume(r).path), { section: "experience", item: 1, field: "start_date" });
});

test("document title must not be blank", () => {
  assert.equal(isTitleValid("CV của tôi"), true);
  assert.equal(isTitleValid("   "), false);
  assert.equal(isTitleValid(""), false);
  assert.equal(isTitleValid(null), false);
  assert.equal(isTitleValid("x".repeat(201)), false);
});
