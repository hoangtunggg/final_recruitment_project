// Phase 11 FE review fixes (wiring, source assertions): abort wiring, cancel, live region, focus, disabled controls, copy, survivors.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const src = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const locale = (lng) => JSON.parse(src(`i18n/locales/${lng}/cvStudio.json`));
const lineCount = (t) => t.split("\n").length;

test("H1 wiring: the hook creates the controller inside the effect and runs parses through runParse with the service function", () => {
  const hook = src("hooks/useStudioParse.js");
  assert.match(hook, /useEffect\(\(\) => attachParseAbort\(abortRef\), \[\]\)/);
  assert.match(hook, /runParse\(abortRef\.current, studioService\.parseResume, file\)/);
  assert.doesNotMatch(hook, /createParseAbort\(\)/, "no controller made during render");
  assert.match(src("utils/resume-studio/parse-abort.js"), /dispose\(\)/);
});

test("H1 wiring: the service passes the signal to the request", () => {
  assert.match(src("services/studioService.js"), /parseResume: async \(file, signal\) => \{[^}]*postForm\(cvStudioUrl\("parse"\), form, signal\)/s);
});

test("M1: a cancel control aborts the request, clears the UI and an abort is not shown as an error", () => {
  const hook = src("hooks/useStudioParse.js");
  assert.match(hook, /cancelParse/);
  assert.match(hook, /abortRef\.current\.cancel\(\)/);
  assert.match(hook, /parse\.reset\(\)/);
  assert.match(hook, /isParseAbort\(parse\.error\) \? null : parse\.error/);
  const waiting = src("components/cv-studio/ParseWaiting.jsx");
  assert.match(waiting, /onClick=\{onCancel\}/);
  assert.match(waiting, /data-testid="parse-cancel"/);
  assert.match(waiting, /source\.cancel/);
  assert.match(src("components/cv-studio/SourcePicker.jsx"), /<ParseWaiting isImage=\{isImageFile\(chosen, capabilities\)\} onCancel=\{onCancel\}/);
  assert.match(src("pages/cv-studio/StudioHomePage.jsx"), /onCancel=\{flow\.cancelParse\}/);
  for (const lng of ["vi", "en"]) {
    const text = locale(lng).source.cancel;
    assert.ok(text, `${lng} source.cancel`);
    assert.doesNotMatch(text, /quota|lượt|hạn mức/i, "no claim about the daily use");
  }
});

test("M2: the live region holds the state text only; the seconds counter is outside it", () => {
  const code = src("components/cv-studio/ParseWaiting.jsx");
  const region = code.slice(code.indexOf('role="status"'), code.indexOf("</div>", code.indexOf('role="status"')));
  assert.match(region, /aria-live="polite"/);
  assert.match(region, /source\.parsing/);
  assert.match(region, /source\.waitingOcr/);
  assert.doesNotMatch(region, /waitedSeconds/);
  assert.match(code, /source\.waitedSeconds/);
  assert.match(code, /return startElapsedTimer\(setElapsedMs\)/);
});

test("M3: focus returns to the error or the parse button when a parse ends", () => {
  const picker = src("components/cv-studio/SourcePicker.jsx");
  assert.match(picker, /useParseFocus\(parsing, error \|\| fetchError\)/);
  const hook = src("hooks/useParseFocus.js");
  assert.match(hook, /parseFocusTarget\(/);
  assert.match(hook, /studio-error/);
  assert.match(hook, /parse-button/);
  assert.match(src("components/cv-studio/StudioError.jsx"), /tabIndex=\{-1\}/);
});

test("L1/L2: the picker checks pixels on the device before upload and locks the controls during a parse", () => {
  const picker = src("components/cv-studio/SourcePicker.jsx");
  assert.match(picker, /pixelProblem\(/);
  assert.match(picker, /type="file"[^>]*disabled=\{parsing\}/);
  assert.equal((picker.match(/disabled=\{parsing\}/g) ?? []).length, 3, "file input + both source tabs");
});

test("L3: imageNote says the photo never leaves our server or goes to an AI, and only masked text is used", () => {
  assert.match(locale("en").source.imageNote, /photo itself never leaves our server and is never sent to an AI/);
  assert.match(locale("en").source.imageNote, /personal details hidden/);
  assert.match(locale("vi").source.imageNote, /thông tin cá nhân/);
  assert.match(locale("vi").source.imageNote, /không bao giờ rời máy chủ/);
  assert.doesNotMatch(src("components/cv-studio/OcrGuidance.jsx"), /\.split\("; "\)/, "tips come from ocrGuideTips");
});

test("survivors: gates and wiring that earlier tests missed", () => {
  const picker = src("components/cv-studio/SourcePicker.jsx");
  assert.match(picker, /\{ocrOffered\(capabilities\) && <OcrGuidance/);
  const confirm = src("components/cv-studio/ParseConfirmation.jsx");
  assert.match(confirm, /\{state\.ocrUsed && <OcrNotice \/>\}/);
  assert.match(confirm, /const warnings = summaryWarnings\(state\);/);
  assert.match(confirm, /\{ count: w\.count, defaultValue/);
  assert.match(confirm, /warnings\.map\(/);
  assert.match(src("components/cv-studio/FieldConfidenceLabel.jsx"), /useContext\(LowOcrContext\)\.has\(fieldKey\)/);
  assert.match(src("components/cv-studio/ResumeEditor.jsx"), /<LowOcrContext\.Provider value=\{lowOcrKeys \?\? NO_KEYS\}>/);
  assert.match(src("components/cv-studio/UnassignedLines.jsx"), /lowOcrLines\?\.has\(line\.line\)/);
  assert.match(src("components/cv-studio/BasicsEditor.jsx"), /fieldKey=\{confidenceKey\("basics", field\)\}/);
});

test("files stay under 200 lines", () => {
  for (const f of ["components/cv-studio/SourcePicker.jsx", "components/cv-studio/ParseWaiting.jsx", "hooks/useStudioParse.js", "utils/resume-studio/parse-abort.js"]) assert.ok(lineCount(src(f)) < 200, f);
});
