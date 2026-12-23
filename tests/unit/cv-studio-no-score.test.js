// One fit score in the app: the job page's. CV Studio shows suggestions, plus the job page's skill comparison without its score.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

test("no CV Studio screen reads a score", () => {
  for (const dir of ["components/cv-studio", "pages/cv-studio"]) {
    for (const file of readdirSync(new URL(`../../src/${dir}`, import.meta.url)).filter((f) => /\.jsx?$/.test(f))) {
      assert.doesNotMatch(src(`${dir}/${file}`), /fit_score|sub_scores|overallScore|row\.score|issue\.impact/, file);
    }
  }
});

test("the texts promise suggestions, not a score", () => {
  for (const [lang, banned] of [["vi", /điểm|chấm|phù hợp/i], ["en", /scor|fit level/i]]) {
    const { review, pane, originalFit, jd } = JSON.parse(src(`i18n/locales/${lang}/cvStudio.json`));
    for (const block of [review, pane, originalFit, jd.table, jd.notice]) assert.doesNotMatch(JSON.stringify(block), banned, lang);
  }
});

test("the job page's comparison shows for a job only, until suggestions for it exist", () => {
  const page = src("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(page, /awaitsReview = source\.selection\.kind === "job" && !rev\.isLoading && !rev\.review/);
  assert.match(page, /awaitsReview && originalFit && <OriginalFitCard/);
  assert.match(src("hooks/useOriginalFit.js"), /enabled: FIT_ENABLED && Boolean\(jobId && resumeId\)/);
});
