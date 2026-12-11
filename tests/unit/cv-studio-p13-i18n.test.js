import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const flat = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const vi = load("vi");
const en = load("en");
const C = "components/cv-studio/";
const FILES = [
  `${C}NewResumeStart.jsx`, `${C}NewResumeGuide.jsx`, `${C}SectionReview.jsx`, `${C}SuggestionDialog.jsx`,
  `${C}ApplyNotice.jsx`,
  `${C}ReviewPanel.jsx`, `${C}BulletListEditor.jsx`, `${C}BasicsEditor.jsx`, "pages/cv-studio/StudioHomePage.jsx", "pages/cv-studio/StudioDocumentPage.jsx",
];
const NEW_NS = /^(newCv|guide|sectionReview|review\.sectionNote)\b/;

test("every literal t() key of the new UI exists in vi and en", () => {
  const viKeys = new Set(flat(vi));
  const enKeys = new Set(flat(en));
  let seen = 0;
  for (const f of FILES) {
    for (const [, key] of src(f).matchAll(/\bt\(\s*"([^"]+)"/g)) {
      if (!NEW_NS.test(key)) continue;
      seen += 1;
      assert.ok(viKeys.has(key), `vi missing ${key} (${f})`);
      assert.ok(enKeys.has(key), `en missing ${key} (${f})`);
    }
  }
  assert.ok(seen > 25, `only ${seen} keys found`);
});

test("keys built from a variable exist for every value", () => {
  const need = [
    ...["basics", "work", "skills", "preview"].map((s) => `guide.steps.${s}`),
    ...["consent", "contract", "dirty", "running"].map((r) => `sectionReview.reason.${r}`),
    "newCv.title", "newCv.lead", "newCv.language", "newCv.languageHint", "newCv.titleLabel", "newCv.defaultTitle", "newCv.create", "newCv.creating", "newCv.noAi",
    "guide.title", "guide.optional", "guide.done", "guide.todo", "guide.goTo", "guide.openPreview",
    "review.sectionNote",
  ];
  const keys = new Set(flat(vi));
  for (const k of need) assert.ok(keys.has(k), `missing ${k}`);
});

test("wording: section review never talks about a score", () => {
  for (const [lang, data] of [["vi", vi], ["en", en]]) {
    for (const [key, value] of Object.entries(data.sectionReview)) {
      if (typeof value === "object") continue;
      assert.doesNotMatch(value, /\d|\/100/, `${lang} sectionReview.${key}`);
      if (key !== "noScore") assert.doesNotMatch(value, /điểm|score/i, `${lang} sectionReview.${key}`);
    }
    assert.match(data.sectionReview.noScore, /điểm|score/i);
    assert.doesNotMatch(JSON.stringify(data.sectionReview), /điểm ATS|ATS score/i);
  }
});
