// CV Studio confirmation screen: which kind of preview the parsed file gets (PDF frame, image, or a "cannot preview" note).
import test from "node:test";
import assert from "node:assert/strict";
import { originalExtension, originalPreviewKind } from "../../src/utils/resume-studio/original-file-preview.js";

const file = (name, type = "") => ({ name, type });

test("PDF by MIME type or by extension", () => {
  assert.equal(originalPreviewKind(file("cv.pdf", "application/pdf")), "pdf");
  assert.equal(originalPreviewKind(file("CV.PDF")), "pdf");
  assert.equal(originalPreviewKind(file("cv", "application/pdf")), "pdf");
});

test("scanned images are shown as images", () => {
  for (const [name, type] of [["scan.png", "image/png"], ["scan.JPG", ""], ["scan.jpeg", "image/jpeg"], ["s.webp", "image/webp"]]) {
    assert.equal(originalPreviewKind(file(name, type)), "image", name);
  }
});

test("DOCX, TXT and unknown files cannot be previewed; no file gives null", () => {
  assert.equal(originalPreviewKind(file("cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")), "none");
  assert.equal(originalPreviewKind(file("cv.txt", "text/plain")), "none");
  assert.equal(originalPreviewKind(file("noext")), "none");
  assert.equal(originalPreviewKind(file("evil.svg", "image/svg+xml")), "none");
  assert.equal(originalPreviewKind(null), null);
  assert.equal(originalPreviewKind(undefined), null);
});

test("originalExtension is upper case and empty without an extension", () => {
  assert.equal(originalExtension(file("cv.docx")), "DOCX");
  assert.equal(originalExtension(file("noext")), "");
  assert.equal(originalExtension(null), "");
});
