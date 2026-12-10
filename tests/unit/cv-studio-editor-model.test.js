import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  addEntry, addItem, addLineToCustomSection, addLink, addString, bulletIdsOf, confidenceKey, removeEntry, removeItem, removeLink,
  removeString, setEntryText, setLink, setScalar, SECTION_ORDER,
} from "../../src/utils/resume-studio/editor-model.js";
import { validateResume } from "../../src/utils/resume-studio/validate-resume.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const base = () => structuredClone(JSON.parse(readFileSync(file, "utf8")).resumes.base);
const ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;

test("every schema section is editable", () => {
  assert.deepEqual(SECTION_ORDER, ["basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections"]);
  const r = base();
  SECTION_ORDER.forEach((s) => assert.ok(s in r, s));
});

test("setScalar changes one field, turns empty text into null and does not mutate", () => {
  const r = base();
  const before = JSON.stringify(r);
  const a = setScalar(r, "basics", null, "headline", "Kỹ sư mới");
  assert.equal(a.basics.headline, "Kỹ sư mới");
  assert.equal(setScalar(a, "basics", null, "headline", "").basics.headline, null);
  const itemId = r.experience[0].id;
  assert.equal(setScalar(r, "experience", itemId, "company", "ACME").experience[0].company, "ACME");
  assert.equal(JSON.stringify(r), before);
});

test("new items get contract-valid unique ids and validate when blank", () => {
  let r = base();
  const ids = new Set();
  for (const section of SECTION_ORDER.slice(1)) {
    const out = addItem(r, section);
    assert.match(out.id, ID);
    assert.ok(!ids.has(out.id));
    ids.add(out.id);
    r = out.resume;
  }
  assert.equal(validateResume(r), null);
  const again = addItem(r, "experience");
  assert.notEqual(again.id, r.experience.at(-1).id);
});

test("bullets: add, edit, remove; a new bullet needs text before the CV is valid", () => {
  const r = base();
  const item = r.experience[0];
  const added = addEntry(r, "experience", item.id);
  assert.match(added.id, /^b_[0-9a-f]{32}$/);
  assert.notEqual(validateResume(added.resume), null, "empty bullet is invalid");
  const typed = setEntryText(added.resume, "experience", item.id, added.id, "Giảm thời gian phản hồi 20%");
  assert.equal(validateResume(typed), null);
  const removed = removeEntry(typed, "experience", item.id, added.id);
  assert.equal(removed.experience[0].bullets.length, item.bullets.length);
  assert.ok(!bulletIdsOf(removed).has(added.id));
  assert.ok(bulletIdsOf(typed).has(added.id));
});

test("string lists and links", () => {
  const r = base();
  const id = r.skills[0].id;
  const a = addString(r, "skills", id, "Docker");
  assert.equal(a.skills[0].items.at(-1), "Docker");
  assert.equal(removeString(a, "skills", id, a.skills[0].items.length - 1).skills[0].items.length, r.skills[0].items.length);
  const l = addLink(r);
  assert.match(l.id, /^link_[0-9a-f]{32}$/);
  const set = setLink(l.resume, l.id, { type: "github", url: "https://github.com/example" });
  assert.equal(validateResume(set), null);
  assert.equal(removeLink(set, l.id).basics.links.length, r.basics.links.length);
});

test("removeItem and unassigned line into a custom section", () => {
  const r = base();
  assert.equal(removeItem(r, "experience", r.experience[0].id).experience.length, r.experience.length - 1);
  const one = addLineToCustomSection(r, "Sở thích: đọc sách", "Khác");
  assert.equal(one.custom_sections.at(-1).items[0].text, "Sở thích: đọc sách");
  const two = addLineToCustomSection(one, "Hoạt động: tình nguyện", "Khác");
  assert.equal(two.custom_sections.length, one.custom_sections.length);
  assert.equal(two.custom_sections.at(-1).items.length, 2);
  assert.equal(validateResume(two), null);
});

test("confidenceKey joins path parts", () => {
  assert.equal(confidenceKey("experience", "exp_1", "bullets", "b1", "text"), "experience/exp_1/bullets/b1/text");
  assert.equal(confidenceKey("basics", null, "full_name"), "basics/full_name");
});
