// Pure reducer behind the parse confirmation screen (phase 07 requirement 4).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  buildResumeToSave, canSave, confirmationReducer, createConfirmationState, getBlockers, looksLikeHomeAddress,
} from "../../src/utils/resume-studio/parse-confirmation-state.js";

const file = fileURLToPath(new URL("../../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url));
const baseResume = () => JSON.parse(JSON.stringify(JSON.parse(readFileSync(file, "utf8")).resumes.base));
const response = (over = {}) => ({
  resume: baseResume(),
  field_confidence: { "basics/full_name": "needs_review", "basics/headline": "exact_match", "experience/exp_1/company": "exact_match" },
  warnings: [],
  unassigned_lines: [{ line: 3, text: "abc", reason: "unclassified" }],
  ...over,
});
const reduce = (state, ...actions) => actions.reduce(confirmationReducer, state);
const reviewed = (s) => confirmationReducer(s, { type: "set_reviewed", reviewed: true });

test("fresh state needs the user to confirm; nothing is saved implicitly", () => {
  const s = createConfirmationState(response());
  assert.deepEqual(getBlockers(s), ["not_reviewed"]);
  assert.equal(canSave(s), false);
  assert.equal(canSave(reviewed(s)), true);
  assert.deepEqual(buildResumeToSave(reviewed(s)), baseResume());
});

test("editing a field drops only that field's confidence label", () => {
  const s = reduce(createConfirmationState(response()),
    { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "Mới" });
  assert.equal(s.resume.basics.headline, "Mới");
  assert.equal("basics/headline" in s.confidence, false);
  assert.equal(s.confidence["basics/full_name"], "needs_review");
  assert.equal(s.confidence["experience/exp_1/company"], "exact_match");
});

test("structural edit drops labels under the section prefix", () => {
  const next = baseResume();
  next.experience = [];
  const s = reduce(createConfirmationState(response()), { type: "replace_resume", resume: next, confidenceKey: "experience" });
  assert.equal("experience/exp_1/company" in s.confidence, false);
  assert.equal(s.confidence["basics/headline"], "exact_match");
});

test("reducer does not mutate the previous state", () => {
  const s0 = createConfirmationState(response());
  const snapshot = JSON.stringify(s0);
  confirmationReducer(s0, { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "Z" });
  assert.equal(JSON.stringify(s0), snapshot);
});

test("language_uncertain: language starts unselected and must be chosen", () => {
  const s = createConfirmationState(response({ warnings: [{ code: "language_uncertain", target: null, lines: [] }] }));
  assert.equal(s.language, null);
  assert.ok(getBlockers(reviewed(s)).includes("language_required"));
  const chosen = reduce(s, { type: "set_language", language: "en" }, { type: "set_reviewed", reviewed: true });
  assert.equal(canSave(chosen), true);
  assert.equal(buildResumeToSave(chosen).language, "en");
  assert.throws(() => buildResumeToSave(reviewed(s)));
});

test("certain language is preselected from the parse result", () => {
  const r = response();
  r.resume.language = "en";
  assert.equal(createConfirmationState(r).language, "en");
});

test("name null must be entered", () => {
  const r = response();
  r.resume.basics.full_name = null;
  const s = reviewed(createConfirmationState(r));
  assert.ok(getBlockers(s).includes("name_required"));
  const typed = reviewed(confirmationReducer(s, { type: "edit_field", path: ["basics", "full_name"], confidenceKey: "basics/full_name", value: "Nguyễn A" }));
  assert.equal(canSave(typed), true);
  assert.ok(getBlockers(reviewed(confirmationReducer(typed, { type: "edit_field", path: ["basics", "full_name"], confidenceKey: "basics/full_name", value: "" }))).includes("name_required"));
});

test("location that looks like a home address is a warning the user can confirm as province/city only", () => {
  for (const addr of ["12 Nguyễn Trãi, Thanh Xuân, Hà Nội", "Số 5 ngõ 10 Láng Hạ", "221B Baker Street, London", "Phường 3, Quận 1, TP.HCM", "Tổ 4, Xã A"]) {
    assert.equal(looksLikeHomeAddress(addr), true, addr);
  }
  for (const ok of ["Hà Nội", "TP. Hồ Chí Minh", "Đà Nẵng", "Ho Chi Minh City", "Thành phố Hải Phòng", null, ""]) {
    assert.equal(looksLikeHomeAddress(ok), false, String(ok));
  }
  const r = response();
  r.resume.basics.location = "Phố Hiến";
  const s = reviewed(createConfirmationState(r));
  assert.ok(getBlockers(s).includes("location_is_address"));
  assert.equal(canSave(s), false);
  const confirmed = confirmationReducer(s, { type: "confirm_location", confirmed: true });
  assert.equal(getBlockers(confirmed).includes("location_is_address"), false);
  assert.equal(canSave(confirmed), true);
  assert.equal(buildResumeToSave(confirmed).basics.location, "Phố Hiến");
  // editing the location asks again
  const edited = reviewed(confirmationReducer(confirmed, { type: "edit_field", path: ["basics", "location"], confidenceKey: "basics/location", value: "12 Nguyễn Trãi" }));
  assert.ok(getBlockers(edited).includes("location_is_address"));
  const fixed = reviewed(confirmationReducer(edited, { type: "edit_field", path: ["basics", "location"], confidenceKey: "basics/location", value: "Hà Nội" }));
  assert.equal(canSave(fixed), true);
});

test("any edit after ticking 'checked all fields' unticks it", () => {
  const s = reviewed(createConfirmationState(response()));
  assert.equal(s.reviewed, true);
  for (const action of [
    { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "Mới" },
    { type: "replace_resume", resume: baseResume(), confidenceKey: "experience" },
    { type: "set_language", language: "en" },
  ]) {
    const next = confirmationReducer(s, action);
    assert.equal(next.reviewed, false, action.type);
    assert.ok(getBlockers(next).includes("not_reviewed"));
  }
});

test("a resume invalid for the contract blocks saving", () => {
  const s = reduce(createConfirmationState(response()),
    { type: "edit_field", path: ["basics", "headline"], confidenceKey: "basics/headline", value: "x".repeat(201) }, { type: "set_reviewed", reviewed: true });
  assert.ok(getBlockers(s).includes("invalid_resume"));
  assert.equal(canSave(s), false);
});

test("confidence labels are never part of the saved resume and carry no numbers", () => {
  const s = reviewed(createConfirmationState(response()));
  assert.equal("field_confidence" in buildResumeToSave(s), false);
});

test("editing inside a list drops the list-level label too (links / bullets / language keys)", () => {
  const s0 = createConfirmationState(response({
    field_confidence: { language: "needs_review", "basics/links": "missing", "experience/exp_1/bullets": "missing", "experience/exp_1/company": "exact_match" },
  }));
  const links = confirmationReducer(s0, { type: "replace_resume", resume: baseResume(), confidenceKey: "basics/links/new" });
  assert.equal("basics/links" in links.confidence, false);
  assert.equal(links.confidence["experience/exp_1/bullets"], "missing");
  const bullet = confirmationReducer(s0, { type: "replace_resume", resume: baseResume(), confidenceKey: "experience/exp_1/bullets/b1/text" });
  assert.equal("experience/exp_1/bullets" in bullet.confidence, false);
  assert.equal(bullet.confidence["experience/exp_1/company"], "exact_match");
  const lang = confirmationReducer(s0, { type: "set_language", language: "en" });
  assert.equal("language" in lang.confidence, false);
  assert.equal(lang.confidence["basics/links"], "missing");
});
