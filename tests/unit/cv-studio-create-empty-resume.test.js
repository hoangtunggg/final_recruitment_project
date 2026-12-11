import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  MANUAL_EXTRACTION_INFO, createEmptyResume, guideSteps, isManualDocument, newDocumentInput,
} from "../../src/utils/resume-studio/create-empty-resume.js";
import { validateResume } from "../../src/utils/resume-studio/validate-resume.js";

const fixture = JSON.parse(
  readFileSync(new URL("../../src/utils/resume-studio/fixtures/v1/empty-resume.example.json", import.meta.url), "utf8")
);

test("createEmptyResume is byte-equal to the AI example (vi) and swaps only the language (en)", () => {
  assert.deepEqual(createEmptyResume("vi"), fixture.resume);
  assert.equal(JSON.stringify(createEmptyResume("vi")), JSON.stringify(fixture.resume));
  assert.equal(JSON.stringify(createEmptyResume("en")), JSON.stringify({ ...fixture.resume, language: "en" }));
  assert.deepEqual(MANUAL_EXTRACTION_INFO, fixture.extraction_info);
  assert.ok(Object.isFrozen(MANUAL_EXTRACTION_INFO));
});

test("an empty resume passes validateResume and is a fresh object per call", () => {
  for (const lang of ["vi", "en"]) assert.equal(validateResume(createEmptyResume(lang)), null);
  const a = createEmptyResume("vi");
  a.experience.push({ id: "x" });
  a.basics.links.push("y");
  assert.deepEqual(createEmptyResume("vi"), fixture.resume);
});

test("a language other than vi / en throws TypeError", () => {
  for (const bad of ["fr", "", null, undefined, "VI"]) assert.throws(() => createEmptyResume(bad), TypeError);
});

test("newDocumentInput trims the title, sends no source resume and manual extraction info", () => {
  const input = newDocumentInput({ language: "en", title: "  CV mới  " });
  assert.equal(input.title, "CV mới");
  assert.equal(input.sourceResumeId, null);
  assert.deepEqual(input.extractionInfo, MANUAL_EXTRACTION_INFO);
  assert.notEqual(input.extractionInfo, MANUAL_EXTRACTION_INFO);
  assert.equal(input.content.language, "en");
  assert.throws(() => newDocumentInput({ language: "vi", title: "   " }), TypeError);
  assert.throws(() => newDocumentInput({ language: "vi", title: 5 }), TypeError);
  assert.equal(newDocumentInput({ language: "vi", title: "😀".repeat(200) }).title.length, 400);
  assert.throws(() => newDocumentInput({ language: "vi", title: "😀".repeat(201) }), TypeError);
});

test("isManualDocument reads extraction_info.extraction_method", () => {
  assert.equal(isManualDocument({ extraction_info: { extraction_method: "manual" } }), true);
  assert.equal(isManualDocument({ extraction_info: { extraction_method: "text_layer" } }), false);
  assert.equal(isManualDocument(null), false);
  assert.equal(isManualDocument({}), false);
});

test("guideSteps: four steps, done flags from the content", () => {
  const ids = (s) => s.map((x) => x.id);
  const empty = guideSteps(createEmptyResume("vi"));
  assert.deepEqual(ids(empty), ["basics", "work", "skills", "preview"]);
  assert.ok(empty.every((s) => s.done === false));
  const mk = (patch) => {
    const r = createEmptyResume("vi");
    return Object.assign(r, patch.top ?? {}, { basics: { ...r.basics, ...(patch.basics ?? {}) } });
  };
  const done = (r) => Object.fromEntries(guideSteps(r).map((s) => [s.id, s.done]));
  assert.equal(done(mk({ basics: { full_name: "A" } })).basics, false);
  assert.equal(done(mk({ basics: { full_name: "A", email: "a@b.co" } })).basics, true);
  assert.equal(done(mk({ basics: { full_name: "A", phone: "0900" } })).basics, true);
  assert.equal(done(mk({ basics: { email: "a@b.co" } })).basics, false);
  assert.equal(done(mk({ top: { projects: [{ id: "p" }] } })).work, true);
  assert.equal(done(mk({ top: { experience: [{ id: "e" }] } })).work, true);
  assert.equal(done(mk({ top: { education: [{ id: "d" }] } })).skills, true);
  assert.equal(done(mk({ top: { skills: [{ id: "s" }] } })).skills, true);
  assert.equal(done(mk({ top: { skills: [{ id: "s" }] } })).preview, false);
});
