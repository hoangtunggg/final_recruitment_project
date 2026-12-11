import assert from "node:assert/strict";
import { test } from "node:test";
import { appliedNotice, failedNotice, noticeParts, pendingOf } from "../../src/utils/resume-studio/apply-notice-model.js";
import { createEmptyDocument, guideOpenInitially, homeView, newDocumentInput } from "../../src/utils/resume-studio/create-empty-resume.js";
import { describeStudioError } from "../../src/services/studio-errors.js";
import { REVISION_CHANGED } from "../../src/utils/resume-studio/generate-flow.js";

const origin = { kind: "generated" };

test("notices keep the origin; stale codes become stale, others error", () => {
  assert.deepEqual(appliedNotice(origin), { type: "applied", origin });
  assert.deepEqual(failedNotice({ code: "stale_original" }, origin).type, "stale");
  const bad = failedNotice({ code: "boom" }, origin);
  assert.deepEqual([bad.type, bad.code, bad.origin], ["error", "boom", origin]);
  assert.equal(failedNotice(new Error("x"), origin).code, "invalid_result");
  assert.equal(failedNotice({ code: "stale_original" }, origin).origin, origin);
});

test("noticeParts: review-again only for a stale review or section, never for a regenerate", () => {
  const stale = { type: "stale" };
  const parts = (notice, extra = {}) => noticeParts({ notice, message: null, canUndo: false, staleAction: "review", canReviewAgain: true, ...extra });
  assert.equal(parts(stale).reviewAgain, true);
  assert.equal(parts(stale, { staleAction: "section" }).reviewAgain, true);
  assert.equal(parts(stale, { staleAction: "regenerate" }).reviewAgain, false);
  assert.equal(parts(stale, { staleAction: "regenerate" }).textKey, "apply.staleGenerated");
  assert.equal(parts(stale).textKey, "apply.stale");
  assert.equal(parts(stale, { canReviewAgain: false }).onlySavedHint, true);
  assert.equal(parts(stale, { staleAction: "regenerate", canReviewAgain: false }).onlySavedHint, false);
  assert.equal(parts({ type: "applied" }).reviewAgain, false);
  assert.equal(parts({ type: "applied" }).textKey, "apply.appliedHint");
  assert.equal(parts(stale, { staleAction: "section" }).reviewKey, "sectionReview.again");
  assert.equal(parts(stale).reviewKey, "apply.reviewAgain");
  assert.equal(noticeParts({ notice: null, message: null, canUndo: false }).show, false);
  assert.equal(noticeParts({ notice: null, message: "m", canUndo: false }).show, true);
  assert.equal(noticeParts({ notice: null, message: null, canUndo: true }).undo, true);
});

test("pendingOf exposes suggestion, sources, tokens and origin", () => {
  assert.deepEqual(pendingOf(null), { suggestion: null, sources: [], tokens: [], planner: null, origin: null });
  const state = { suggestion: { id: 1 }, sources: [{ ref: "f1" }], tokens: [{ text: "x" }], planner: "rules", origin };
  assert.deepEqual(pendingOf(state), state);
});

test("home view: the new-CV card needs the consent, not the AI capabilities", () => {
  const v = (p = {}) => homeView({ consentLoading: false, consentError: null, capabilitiesError: null, granted: true, parsing: false, parsed: false, ...p });
  assert.deepEqual(v(), { branch: "granted", showNewCv: true, showPicker: true, capabilitiesError: null });
  assert.equal(v({ consentLoading: true }).branch, "loading");
  assert.equal(v({ consentLoading: true }).showNewCv, false);
  assert.deepEqual([v({ consentError: new Error("x") }).branch, v({ consentError: new Error("x") }).showNewCv], ["error", false]);
  assert.deepEqual([v({ granted: false }).branch, v({ granted: false }).showNewCv, v({ granted: false }).showPicker], ["consent", false, false]);
  const err = new Error("caps");
  assert.deepEqual(v({ capabilitiesError: err }), { branch: "granted", showNewCv: true, showPicker: false, capabilitiesError: err });
  assert.equal(v({ parsing: true }).showNewCv, false);
  assert.equal(v({ parsed: true }).showNewCv, false);
  assert.equal(v({ parsed: true }).showPicker, false);
});

test("createEmptyDocument sends the manual extraction info and no source resume", async () => {
  let seen = null;
  await createEmptyDocument(async (input) => { seen = input; return { id: "d" } }, { language: "vi", title: " CV " });
  assert.deepEqual(seen, newDocumentInput({ language: "vi", title: "CV" }));
  assert.equal(seen.extractionInfo.extraction_method, "manual");
  assert.equal(seen.sourceResumeId, null);
});

test("guide: open at the start while nothing is done, decided once from the first content", () => {
  assert.equal(guideOpenInitially({ basics: {}, experience: [], projects: [], skills: [], education: [] }), true);
  assert.equal(guideOpenInitially({ basics: { full_name: "A", email: "a@b.vn" }, experience: [], projects: [], skills: [], education: [] }), false);
});

test("revision-changed answer has its own message descriptor", () => {
  const d = describeStudioError(REVISION_CHANGED);
  assert.equal(d.key, "generate.revisionChanged");
});
