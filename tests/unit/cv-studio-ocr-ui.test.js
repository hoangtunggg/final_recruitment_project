// Phase 11 FE-B: source assertions for the OCR UI wiring (guidance, waiting, low-confidence marks, fixtures, E2E gating).
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const src = (path) => read(`src/${path}`);
const lines = (text) => text.split("\n").length;
const locale = (lng) => JSON.parse(src(`i18n/locales/${lng}/cvStudio.json`));

test("OcrGuidance exists, is shown only when OCR is offered and uses the guide strings", () => {
  const code = src("components/cv-studio/OcrGuidance.jsx");
  assert.match(code, /source\.ocrGuideTitle/);
  assert.match(code, /source\.ocrGuide/);
  assert.match(code, /source\.imageNote/);
  assert.match(code, /data-testid="ocr-guidance"/);
  assert.match(src("utils/resume-studio/ocr-guide.js"), /max_pages/);
  const picker = src("components/cv-studio/SourcePicker.jsx");
  assert.match(picker, /ocrOffered\(capabilities\)/);
  assert.match(picker, /<OcrGuidance /);
  assert.match(picker, /isImageFile\(/);
});

test("ParseWaiting is a polite status with real elapsed seconds, no percentage and a cleaned-up timer", () => {
  const code = src("components/cv-studio/ParseWaiting.jsx");
  assert.match(code, /role="status"/);
  assert.match(code, /aria-live="polite"/);
  assert.match(code, /data-testid="parse-waiting"/);
  assert.match(code, /aria-hidden="true"/);
  assert.match(code, /waitingState\(/);
  assert.match(code, /source\.waitingOcr/);
  assert.match(code, /source\.waitedSeconds/);
  assert.match(src("utils/resume-studio/parse-waiting.js"), /clearIntervalFn\(timer\)/);
  assert.doesNotMatch(code, /%|progress|aria-valuenow/i);
  const picker = src("components/cv-studio/SourcePicker.jsx");
  assert.match(picker, /<ParseWaiting /);
  assert.match(picker, /data-testid="parse-button"/);
});

test("confirmation shows the OCR notice, marks low lines/fields and uses summaryWarnings", () => {
  const confirm = src("components/cv-studio/ParseConfirmation.jsx");
  assert.match(confirm, /ocrUsed/);
  assert.match(confirm, /<OcrNotice/);
  assert.match(confirm, /summaryWarnings\(/);
  assert.match(confirm, /lowOcrKeys/);
  assert.match(confirm, /lowOcrLines/);
  assert.match(src("components/cv-studio/OcrNotice.jsx"), /data-testid="ocr-notice"/);
  assert.match(src("components/cv-studio/OcrNotice.jsx"), /confirm\.ocrNotice/);
  const label = src("components/cv-studio/FieldConfidenceLabel.jsx");
  assert.match(label, /testId = "ocr-low"/);
  assert.match(label, /data-key/);
  assert.match(label, /confirm\.lowOcrBadge/);
  assert.match(label, /aria-hidden="true"/); // icon is decorative, the text carries the meaning
  const unassigned = src("components/cv-studio/UnassignedLines.jsx");
  assert.match(unassigned, /testId="unassigned-low"/);
  assert.match(unassigned, /lowOcrLines/);
  assert.match(unassigned, /LowOcrBadge/); // same text badge as the fields
});

test("the low-OCR key set reaches every field label", () => {
  assert.match(src("components/cv-studio/ResumeEditor.jsx"), /lowOcrKeys/);
  for (const f of ["EditorField", "BasicsEditor", "ResumeSectionEditor", "BulletListEditor", "StringListEditor"]) {
    assert.match(src(`components/cv-studio/${f}.jsx`), /fieldKey|lowKey/, f);
  }
});

test("StudioError exposes the reason key for E2E", () => {
  assert.match(src("components/cv-studio/StudioError.jsx"), /data-error-key=\{d\.key\}/);
});

test("new i18n keys exist in vi and en with the same shape", () => {
  for (const lng of ["vi", "en"]) {
    const s = locale(lng).source;
    for (const k of ["ocrGuideTitle", "ocrGuide", "imageNote", "waitingOcr", "waitedSeconds"]) assert.ok(s[k], `${lng} source.${k}`);
    assert.match(s.ocrGuide, /\{\{pages\}\}/);
    assert.ok(locale(lng).confirm.ocrNotice && locale(lng).confirm.lowOcrBadge);
  }
});

test("fixture generator and fixtures are committed and small", () => {
  const script = read("scripts/make-cv-ocr-fixtures.py");
  assert.match(script, /Nguyễn Văn Mẫu/);
  assert.match(script, /example\.com/);
  assert.doesNotMatch(script, /random|time\.time/);
  for (const f of ["cv-vi.png", "cv-scan.pdf", "cv-mixed.pdf"]) {
    const path = `e2e/fixtures/${f}`;
    assert.ok(existsSync(new URL(`../../${path}`, import.meta.url)), path);
    assert.ok(statSync(new URL(`../../${path}`, import.meta.url)).size <= 1024 * 1024, `${path} <= 1 MB`);
  }
  assert.match(read("e2e/fixtures/cv-mixed.pdf").slice(0, 8), /^%PDF-/);
});

test("OCR E2E spec is gated by both flags, covers scenarios 10-18 and stays under 400 lines", () => {
  const spec = read("e2e/cv-studio-ocr.spec.js");
  assert.match(spec, /E2E_CV_STUDIO_OCR/);
  assert.match(spec, /E2E_CV_STUDIO/);
  assert.match(spec, /PARSE_TIMEOUT_OCR = 90_000/);
  for (let n = 10; n <= 18; n += 1) assert.match(spec, new RegExp(`test\\("${n}\\. `), `scenario ${n}`);
  assert.ok(lines(spec) < 400);
  const cfg = read("playwright.config.js");
  assert.match(cfg, /E2E_CV_STUDIO_OCR/);
});

test("OCR UI files stay under 200 lines", () => {
  for (const f of ["OcrGuidance", "ParseWaiting", "OcrNotice", "SourcePicker", "ParseConfirmation", "UnassignedLines", "FieldConfidenceLabel", "BasicsEditor", "ResumeSectionEditor", "BulletListEditor"]) {
    assert.ok(lines(src(`components/cv-studio/${f}.jsx`)) < 200, f);
  }
});
