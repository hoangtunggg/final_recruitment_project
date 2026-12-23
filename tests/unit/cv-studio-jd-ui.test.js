import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const lines = (text) => text.split("\n").length;
const dirs = ["components/cv-studio", "pages/cv-studio"];
const files = dirs.flatMap((d) => readdirSync(new URL(`../../src/${d}`, import.meta.url)).filter((f) => /\.jsx?$/.test(f)).map((f) => `${d}/${f}`));

test("SkillMatchTable decides actions with rowAction and has no add button", () => {
  const code = src("components/cv-studio/SkillMatchTable.jsx");
  assert.match(code, /skillCell\(/);
  assert.doesNotMatch(code, /skill-add/);
  assert.equal(code.match(/data-testid="skill-confirm"/g)?.length, 1);
  assert.match(code, /action === "confirm"[\s\S]*skill-confirm/);
  assert.match(code, /kind === "note"/);
  assert.match(code, /skill-evidence-link/);
  assert.match(code, /data-testid="skill-match-table"/);
  assert.match(code, /data-testid="skill-row"/);
});

test("JobSourcePicker keeps pasted text out of autofill and checks it with pastedJdState", () => {
  const code = src("components/cv-studio/JobSourcePicker.jsx");
  assert.match(code, /autoComplete="off"/);
  assert.match(code, /pastedJdState\(/);
  for (const id of ["jd-source-none", "jd-source-job", "jd-source-pasted"]) assert.match(code, new RegExp(id));
});

test("job page button: only with cvCheckTo, only for signed-in jobseekers behind the JD flag", () => {
  const header = src("pages/public/job-detail/JobDetailHeader.jsx");
  assert.match(header, /cvCheckTo && [\s\S]*job-cv-check-cta/);
  const page = src("pages/public/JobDetailPage.jsx");
  assert.match(page, /CV_STUDIO_JD_ENABLED/);
  assert.match(page, /"jobseeker"/);
  assert.match(page, /studioJobUrl\(/);
  // The fit panel owns the button; the header shows it only while that panel is off.
  assert.match(page, /studioEnabled && !showAnalysis \?/);
  assert.match(src("components/candidate/JobMatchAnalysis.jsx"), /showStudio && [\s\S]*job-cv-check-cta/);
  // The fit check starts from the action row of the header; the panel opens under it.
  assert.match(header, /onCheckFit && [\s\S]*job-check-fit/);
  assert.ok(page.indexOf("<JobDetailHeader") < page.indexOf("<JobMatchAnalysis"));
});

test("CV Studio UI never touches JobMatchAnalysis, storage or console", () => {
  for (const f of files) {
    const code = src(f);
    assert.doesNotMatch(code, /JobMatchAnalysis/, f);
    assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB|console\./, f);
  }
});

test("panel and pages wire the new parts", () => {
  const panel = src("components/cv-studio/ReviewPanel.jsx");
  assert.match(panel, /<ReviewFreshness/);
  assert.match(panel, /<SkillMatchTable/);
  assert.match(src("pages/cv-studio/StudioHomePage.jsx"), /studioJobUrl\(/);
  assert.match(src("components/cv-studio/DocumentsList.jsx"), /studioJobUrl\(/);
  const page = src("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /useStudioJob\(/);
  assert.match(page, /<JobSourcePicker/);
  assert.match(page, /parseJobIdParam\(/);
  assert.match(src("components/cv-studio/IssueCard.jsx"), /id=\{`\$\{idPrefix\}issue-/);
  assert.doesNotMatch(src("components/cv-studio/ReviewStatus.jsx"), /review-stale/);
  assert.match(src("components/cv-studio/ReviewFreshness.jsx"), /review-stale/);
});

test("apply is gated on the document freshness only", () => {
  assert.match(src("components/cv-studio/ReviewPanel.jsx"), /docFresh/);
});

test("components stay under 200 lines", () => {
  for (const f of [...files, "pages/public/job-detail/JobDetailHeader.jsx", "pages/public/JobDetailPage.jsx"]) assert.ok(lines(src(f)) < 200, `${f} has ${lines(src(f))} lines`);
});
