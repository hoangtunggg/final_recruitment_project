import assert from "node:assert/strict";
import test from "node:test";
import { isPreviewable, resumeFileName } from "../../src/utils/applicant-resume-file.js";

const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

test("only PDF is shown in the page", () => {
  assert.equal(isPreviewable("application/pdf"), true);
  assert.equal(isPreviewable("Application/PDF; charset=binary"), true);
  for (const type of [DOCX, "text/html", "image/svg+xml", "", undefined]) assert.equal(isPreviewable(type), false);
});

test("download name keeps Vietnamese letters and the real file type", () => {
  assert.equal(resumeFileName("Phạm Hữu Phúc", "application/pdf"), "CV - Phạm Hữu Phúc.pdf");
  assert.equal(resumeFileName("Phạm Hữu Phúc", DOCX), "CV - Phạm Hữu Phúc.docx");
  assert.equal(resumeFileName('a/b\\c:"d"', "application/pdf"), "CV - a b c d.pdf");
  assert.equal(resumeFileName(undefined, undefined), "CV.pdf");
});
