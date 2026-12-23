// The button next to a bullet and the suggestions column show one and the same suggestion in one dialog.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { isBulletFill, shownBulletSuggestion } from "../../src/utils/resume-studio/bullet-suggestion.js";

const target = { section: "experience", item_id: "e1", bullet_id: "b1", field: "text" };
const suggestion = (over = {}) => ({ op: "replace", target, grounding: "user_input", conflict_key: "k1", placeholders: [{ key: "metric" }], ...over });
const reviewOf = (...suggestions) => ({ result: { issues: suggestions.map((s) => ({ suggestion_status: "ready", suggestion: s })) } });
const find = (review, over = {}) => shownBulletSuggestion({ review, docFresh: true, target, isConflictDisabled: () => false, ...over });
const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("the suggestion shown for the bullet is reused", () => {
  const s = suggestion();
  assert.equal(find(reviewOf(suggestion({ target: { ...target, bullet_id: "b2" } }), s)), s);
});

test("nothing is reused when the review is missing, old, unavailable or already applied", () => {
  assert.equal(find(null), null);
  assert.equal(find(reviewOf(suggestion()), { docFresh: false }), null);
  assert.equal(find({ result: { issues: [{ suggestion_status: "unavailable", suggestion: null }] } }), null);
  assert.equal(find(reviewOf(suggestion()), { isConflictDisabled: (key) => key === "k1" }), null);
});

test("other bullets, and other operations are not taken for the bullet", () => {
  for (const over of [
    { target: { ...target, item_id: "e2" } }, { target: { ...target, section: "projects" } },
    { target: { ...target, bullet_id: null } }, { op: "remove" },
  ]) assert.equal(find(reviewOf(suggestion(over))), null, JSON.stringify(over));
});

test("a skill suggestion is reused too, after one about the wording", () => {
  const skill = suggestion({ grounding: "confirmed_skill", placeholders: [] });
  const wording = suggestion();
  assert.equal(find(reviewOf(skill)), skill);
  assert.equal(find(reviewOf(skill, wording)), wording);
});

test("only blanks on an existing bullet get the bullet title", () => {
  assert.equal(isBulletFill(suggestion()), true);
  assert.equal(isBulletFill(suggestion({ placeholders: [] })), false);
  assert.equal(isBulletFill(suggestion({ target: { ...target, bullet_id: null } })), false);
  assert.equal(isBulletFill(null), false);
});

test("the page looks for the shown suggestion first and the dialog hands blanks over to the shared one", () => {
  assert.match(read("pages/cv-studio/StudioDocumentPage.jsx"), /onRewrite: suggestForBullet/);
  const dialog = read("components/cv-studio/RewriteDialog.jsx");
  assert.match(dialog, /if \(!target \|\| known\)/); // no request when the suggestion is known
  assert.match(dialog, /needsDialog\(variant\)/);
});

test("no text of this feature promises a rewrite", () => {
  for (const [lang, word] of [["vi", /viết lại/i], ["en", /rewrit/i]])
    assert.doesNotMatch(JSON.stringify(Object.values(JSON.parse(read(`i18n/locales/${lang}/cvStudio.json`)).rewrite)), word);
});
