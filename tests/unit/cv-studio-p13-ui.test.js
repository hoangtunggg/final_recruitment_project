import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const C = "components/cv-studio/";
const NEW = [
  `${C}NewResumeStart.jsx`, `${C}NewResumeGuide.jsx`, `${C}SectionReview.jsx`, `${C}FactsForm.jsx`, `${C}GenerationSources.jsx`,
  `${C}GenerateBody.jsx`, `${C}GenerateButton.jsx`, `${C}GenerateBulletDialog.jsx`, `${C}GenerateSummaryDialog.jsx`, "hooks/useSectionTools.js",
];
const CHANGED = [
  `${C}ResumeEditor.jsx`, `${C}ResumeSectionEditor.jsx`, `${C}BulletListEditor.jsx`, `${C}BasicsEditor.jsx`, `${C}IssueCard.jsx`,
  `${C}SuggestionDialog.jsx`, `${C}ApplyNotice.jsx`, `${C}ReviewPanel.jsx`, "pages/cv-studio/StudioHomePage.jsx", "pages/cv-studio/StudioDocumentPage.jsx",
];

test("home: the new-CV card is in the granted branch only and builds its input with newDocumentInput", () => {
  const home = src("pages/cv-studio/StudioHomePage.jsx");
  assert.equal(home.match(/<NewResumeStart/g)?.length, 1);
  assert.match(home, /createEmptyDocument\(/);
  assert.match(home, /homeView\(/);
  assert.match(home, /flow\.resetCreate\(\)/, "an old card error does not follow into a parse");
  assert.ok(home.indexOf("<NewResumeStart") < home.indexOf("<ConsentPanel"), "card sits in the granted branch, before the consent panel branch");
  const start = src(`${C}NewResumeStart.jsx`);
  assert.doesNotMatch(start, /parseFile|reviewDocument|generateText|reviewSection/);
  for (const id of ["new-cv-card", "new-cv-language-", "new-cv-title", "new-cv-create"]) assert.match(start, new RegExp(id));
  assert.match(start, /<fieldset/);
});

test("guide is a collapsible details list driven by guideSteps", () => {
  const guide = src(`${C}NewResumeGuide.jsx`);
  assert.match(guide, /<details/);
  assert.match(guide, /data-testid="new-cv-guide"/);
  assert.match(guide, /guideSteps\(/);
  assert.match(guide, /scrollIntoView/);
  assert.match(src(`${C}ResumeEditor.jsx`), /tabIndex=\{-1\}/);
});

test("SectionReview never names a score and reuses IssueCard without impact points", () => {
  for (const f of [`${C}SectionReview.jsx`, "hooks/useSectionReview.js"]) assert.doesNotMatch(src(f), /fit_score|sub_scores|score_basis|ScoreBreakdown|impactPoints|\/100/, f);
  const code = src(`${C}SectionReview.jsx`);
  assert.match(code, /idPrefix=/);
  assert.match(code, /showImpact=\{false\}/);
  assert.match(code, /data-testid="section-review-button"/);
  assert.match(code, /data-testid="section-review-result"/);
  assert.match(code, /aria-describedby/);
  assert.match(code, /sectionFresh\(/);
  assert.match(src(`${C}IssueCard.jsx`), /idPrefix/);
  assert.match(src(`${C}IssueCard.jsx`), /showImpact/);
});

test("facts form: no autofill, every slot checked with factProblems", () => {
  const form = src(`${C}FactsForm.jsx`);
  assert.match(form, /autoComplete="off"/);
  assert.match(form, /factProblems\(/);
  assert.match(form, /role="alert"/);
  assert.match(form, /aria-describedby/);
});

test("generate dialogs cancel the call and clear facts on close; confirmation is not asked here", () => {
  for (const [file, id] of [["GenerateBulletDialog", "generate-bullet-dialog"], ["GenerateSummaryDialog", "generate-summary-dialog"]]) {
    const code = src(`${C}${file}.jsx`);
    assert.match(code, /useGenerateDialog\(/, file);
    assert.match(code, /generateRequest\(/, file);
    assert.match(code, new RegExp(id), file);
    assert.doesNotMatch(code, /type="checkbox"|facts_correct|confirmation-/, file);
  }
  const hook = src("hooks/useGenerateDialog.js");
  assert.match(hook, /finishGenerate\(gen, \(\) => setSlots\(EMPTY_SLOTS\)\)/);
  assert.match(hook, /close: \(\) => \{ finish\(\); onClose\(\); \}/);
  assert.match(hook, /use: \(outcome\) => \{ finish\(\); onUse\(outcome\); onClose\(\); \}/);
  const body = src(`${C}GenerateBody.jsx`);
  assert.match(body, /onUse\(outcome\)/);
  assert.match(body, /focusIdFor\(/);
  assert.match(body, /onClick=\{onClose\} data-testid="generate-cancel"/);
  for (const id of ["generate-submit", "generate-preview", "generate-discard", "generate-use"]) assert.match(body, new RegExp(id));
  assert.match(body, /data-reason=/);
  assert.match(body, /<GenerationSources/);
  assert.doesNotMatch(body, /type="checkbox"/);
});

test("SuggestionDialog shows the sources and blocks apply without one; ApplyNotice keeps the stale action", () => {
  const dialog = src(`${C}SuggestionDialog.jsx`);
  assert.match(dialog, /<GenerationSources/);
  assert.match(dialog, /applyReady\(/);
  assert.match(dialog, /showsSources\(/);
  const notice = src(`${C}ApplyNotice.jsx`);
  assert.match(notice, /staleAction/);
  assert.match(notice, /noticeParts\(/);
  assert.match(src("utils/resume-studio/apply-notice-model.js"), /apply\.staleGenerated/);
  assert.match(src(`${C}ReviewPanel.jsx`), /review-section-note/);
  assert.match(src(`${C}GenerationSources.jsx`), /<ol/);
  assert.match(src(`${C}GenerationSources.jsx`), /sourceRows\(/);
});

test("buttons and page wiring", () => {
  assert.match(src(`${C}BulletListEditor.jsx`), /generate-bullet-button/);
  assert.match(src(`${C}BasicsEditor.jsx`), /generate-summary-button/);
  const page = src("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /useSectionTools\(/);
  assert.match(page, /isManualDocument\(/);
  assert.match(page, /<GenerateBulletDialog/);
  assert.match(page, /<GenerateSummaryDialog/);
  const tools = src("hooks/useSectionTools.js");
  assert.match(tools, /toolEntries\(/);
  assert.match(page, /consentGranted: isGranted\(consent\)/);
  assert.match(page, /generatedApply\(requestApply\)/);
  assert.match(page, /reviewAgainState\(/);
  assert.match(tools, /entries\.review\.enabled \? sections\.run\(section\)/);
  assert.match(tools, /CV_STUDIO_SECTION_REVIEW_ENABLED/);
  assert.match(tools, /CV_STUDIO_GENERATE_ENABLED/);
  assert.doesNotMatch(tools, /useEffect\([^]*?\brun\(/);
});

test("new and changed files keep facts out of storage, logs, toasts and router state; stay under 200 lines", () => {
  for (const f of [...NEW, ...CHANGED]) {
    const code = src(f);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|console\.|toast\(|navigate\([^)]*state/, f);
    assert.ok(code.split("\n").length <= 200, `${f} has ${code.split("\n").length} lines`);
  }
});

test("flags and env files list both new flags as false by default", () => {
  const root = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const name of ["VITE_CV_STUDIO_SECTION_REVIEW_ENABLED", "VITE_CV_STUDIO_GENERATE_ENABLED"]) {
    assert.match(root(".env.example"), new RegExp(`^${name}=false$`, "m"));
    assert.match(root("Dockerfile.production"), new RegExp(`ARG ${name}=false\\nENV ${name}=\\$\\{${name}\\}`));
  }
  const pw = root("playwright.config.js");
  assert.match(pw, /VITE_CV_STUDIO_SECTION_REVIEW_ENABLED/);
  assert.match(pw, /VITE_CV_STUDIO_GENERATE_ENABLED/);
  assert.match(pw, /E2E_CV_STUDIO_P13/);
});

test("wiring pins: the hooks and the page hand the real values to the pure decisions", () => {
  const tools = src("hooks/useSectionTools.js");
  assert.match(tools, /sectionReview: CV_STUDIO_SECTION_REVIEW_ENABLED, generate: CV_STUDIO_GENERATE_ENABLED/);
  const review = src("hooks/useSectionReview.js");
  assert.match(review, /busy: slot\.current\.active/);
  assert.equal(review.match(/job\.live\(guard\.current\.isCurrent\(ticket\)\)/g)?.length, 2, "stored answer and error both need a current ticket");
  assert.match(review, /sectionReview\(plan\.id, plan\.language, plan\.scopeKey\)/);
  assert.match(review, /if \(mine\.abort\(\)\) setRunningSection\(null\)/);
  const gen = src("hooks/useStudioGenerate.js");
  assert.match(gen, /if \(live\(\)\) setError\(describeStudioError\(e\)\)/);
  assert.match(gen, /run\.live\(guard\.current\.isCurrent\(ticket\)\)/);
  assert.match(gen, /action === "changed"[^]*?setError\(REVISION_CHANGED\)/);
  const page = src("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /savedResume: saved, dirty: doc\.dirty/);
  assert.match(page, /sources=\{flow\.pendingSources\}/);
  assert.match(page, /canReviewAgain=\{again\.can\} reviewing=\{again\.running\}/);
  const home = src("pages/cv-studio/StudioHomePage.jsx");
  assert.match(home, /\{view\.showNewCv && <NewResumeStart/);
  assert.match(home, /\{view\.showPicker && \(/);
  assert.match(home, /createEmptyDocument\(flow\.createDocument, values\)/);
  const guide = src(`${C}NewResumeGuide.jsx`);
  assert.match(guide, /useState\(\(\) => guideOpenInitially\(content\)\)/);
  assert.match(guide, /guide\.goToStep/);
  assert.match(src(`${C}SectionReview.jsx`), /sectionApplyAllowed\(result, revision, contractOk\)/);
  assert.match(src(`${C}SectionReview.jsx`), /buttonLabel", \{ action, section: name \}/);
  assert.match(src(`${C}GenerateButton.jsx`), /entry\.reason \?\? entry\.hint/);
  assert.match(src(`${C}GenerateSummaryDialog.jsx`), /canSubmit=\{request !== null\}/);
  assert.match(src("hooks/useSuggestionFlow.js"), /appliedNotice\(origin\)/);
});
