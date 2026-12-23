// "Use this CV to apply" (CV Studio -> PDF -> library) and choosing a saved CV in the application form.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { cvPdfDefinition, cvPdfName } from "../../src/utils/resume-studio/cv-pdf-definition.js";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const t = (key) => key;
const empty = { basics: { links: [] }, experience: [], projects: [], education: [], skills: [], certifications: [], languages: [], awards: [], custom_sections: [] };
const textsOf = (node) => (typeof node === "string" ? [node] : Array.isArray(node) ? node.flatMap(textsOf) : node ? [node.text, node.stack, node.ul].flatMap((x) => (x ? textsOf(x) : [])) : []);

test("file name: plain letters, .pdf, numbered when taken", () => {
  assert.equal(cvPdfName("CV Nguyễn Đức Khoa"), "CV-Nguyen-Duc-Khoa.pdf");
  assert.equal(cvPdfName("my cv.docx"), "my-cv.pdf");
  assert.equal(cvPdfName("  ***  "), "CV.pdf");
  assert.equal(cvPdfName("a", ["A.pdf", "a-2.pdf", undefined]), "a-3.pdf");
});

test("the PDF holds every part of the CV in the order of the print view", () => {
  const cv = {
    ...empty,
    basics: { full_name: "Khoa", headline: "Dev", email: "a@b.c", phone: "09", location: "Hue", summary: "S1", links: [{ url: "https://x.vn" }] },
    experience: [{ title: "E1", company: "C1", start_date: "2020", end_date: "2021", bullets: [{ text: "b1" }, { text: "b2" }], tech_stack: ["T1"] }],
    projects: [{ name: "P1", role: "R1", bullets: [], tech_stack: [], url: "https://p.vn" }],
    education: [{ school: "U1", degree: "D1", major: "M1", gpa: "3.5" }],
    skills: [{ group: "G1", items: ["i1", "i2"] }],
    certifications: [{ name: "N1", issuer: "I1", date: "2022" }],
    languages: [{ name: "L1", level: "B2" }],
    awards: [{ name: "A1" }],
    custom_sections: [{ title: "Khác", items: [{ text: "o1" }, { text: "o2" }] }],
  };
  const all = textsOf(cvPdfDefinition(cv, t).content).join("|");
  let from = 0;
  for (const part of ["Khoa", "Dev", "a@b.c · 09 · Hue", "https://x.vn", "S1", "E1 — C1", "2020 – 2021", "b1", "b2", "T1", "P1 — R1", "https://p.vn", "U1 — D1, M1", "GPA 3.5", "G1: ", "i1, i2", "N1 — I1 — 2022", "L1 — B2", "A1", "KHÁC", "o1", "o2"]) {
    const at = all.indexOf(part, from);
    assert.ok(at >= 0, `${part} missing or out of order`);
    from = at;
  }
});

test("empty sections have no heading; unsafe links are plain text; accents are composed", () => {
  assert.deepEqual(textsOf(cvPdfDefinition(empty, t).content).filter(Boolean), []);
  const out = cvPdfDefinition({ ...empty, basics: { full_name: "Nguyễn".normalize("NFD"), links: [{ url: "javascript:alert(1)" }] } }, t);
  assert.equal(out.content[0].text, "Nguyễn");
  assert.equal(JSON.stringify(out).includes('"link"'), false);
});

test("symbols missing from the PDF font are replaced, never dropped silently into boxes", () => {
  const summary = "3 giây → 0,8 giây ✓ C© 1° 🙂";
  assert.ok(textsOf(cvPdfDefinition({ ...empty, basics: { links: [], summary } }, t).content).includes("3 giây -> 0,8 giây • C© 1° "));
});

test("the PDF library is loaded on demand only", () => {
  assert.doesNotMatch(read("utils/resume-studio/cv-pdf-file.js"), /^import .*pdfmake/m);
});

test("texts of the button and of the application form exist in vi and en", () => {
  const button = [...read("components/cv-studio/UseForApplying.jsx").matchAll(/"applyCv\.(\w+)"/g)].map((m) => m[1]);
  assert.ok(button.length >= 6);
  for (const lang of ["vi", "en"]) {
    const studio = JSON.parse(read(`i18n/locales/${lang}/cvStudio.json`));
    const { apply } = JSON.parse(read(`i18n/locales/${lang}/public.json`));
    for (const key of button) assert.ok(studio.applyCv[key], `${lang} ${key}`);
    assert.ok(apply.resumeChoose && apply.resumeHint && apply.errors.savedCvFailed);
  }
});
