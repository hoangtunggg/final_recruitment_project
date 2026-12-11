// Phase 11 FE-A: image formats appear only when capabilities offer them; client checks for images; waiting model; abort on unmount.
import assert from "node:assert/strict";
import test from "node:test";
import { acceptAttribute, allowedExtensions, checkFile, isImageFile, libraryExtensions, ocrOffered, sourceState } from "../../src/utils/resume-studio/source-model.js";
import { OCR_NOTICE_AFTER_MS, waitingState } from "../../src/utils/resume-studio/parse-waiting.js";
import { createParseAbort } from "../../src/utils/resume-studio/parse-abort.js";

const base = [
  { id: "pdf", extensions: [".pdf"], ocr: false },
  { id: "docx", extensions: [".docx"], ocr: false },
];
const images = [
  { id: "jpg", extensions: [".jpg", ".jpeg"], ocr: true },
  { id: "png", extensions: [".png"], ocr: true },
  { id: "webp", extensions: [".webp"], ocr: true },
];
const caps = (formats) => ({ formats, max_file_bytes: 5 * 1024 * 1024, features: { parse: true } });
const off = caps(base);
const on = caps([{ ...base[0], ocr: true }, base[1], ...images]);

test("accept lists image extensions and MIME only when capabilities offer them", () => {
  const tokens = acceptAttribute(on).split(",");
  for (const t of [".jpg", ".jpeg", "image/jpeg", ".png", "image/png", ".webp", "image/webp"]) assert.ok(tokens.includes(t), t);
  const offTokens = acceptAttribute(off).split(",");
  assert.ok(!offTokens.some((t) => t.startsWith("image/") || [".jpg", ".png", ".webp"].includes(t)));
});

test("ocrOffered is true only when some format has ocr === true", () => {
  assert.equal(ocrOffered(on), true);
  assert.equal(ocrOffered(off), false);
  assert.equal(ocrOffered(caps([{ id: "pdf", extensions: [".pdf"], ocr: "true" }])), false);
  assert.equal(ocrOffered(null), false);
});

test("isImageFile follows the image extensions of capabilities", () => {
  assert.equal(isImageFile({ name: "A.PNG" }, on), true);
  assert.equal(isImageFile({ name: "a.jpeg" }, on), true);
  assert.equal(isImageFile({ name: "a.pdf" }, on), false);
  assert.equal(isImageFile({ name: "a.png" }, off), false);
  assert.equal(isImageFile(null, on), false);
});

test("checkFile: images pass only when offered; size limit applies; HEIC and a wrong declared type are refused", () => {
  assert.equal(checkFile({ name: "a.png", size: 100, type: "image/png" }, on), null);
  assert.equal(checkFile({ name: "a.jpg", size: 100, type: "" }, on), null); // browsers may send no type
  assert.equal(checkFile({ name: "a.png", size: 100 }, off), "unsupported");
  assert.equal(checkFile({ name: "a.heic", size: 100 }, on), "unsupported");
  assert.equal(checkFile({ name: "a.png", size: 6 * 1024 * 1024 }, on), "too_large");
  assert.equal(checkFile({ name: "a.png", size: 100, type: "application/zip" }, on), "unsupported");
  assert.equal(checkFile({ name: "a.jpg", size: 100, type: "image/png" }, on), "unsupported");
  assert.equal(sourceState({ mode: "upload", file: { name: "a.png", size: 5 }, capabilities: off }).problem, "unsupported");
  assert.equal(sourceState({ mode: "upload", file: { name: "a.png", size: 5 }, capabilities: on }).ready, true);
});

test("the library never lists images", () => {
  assert.deepEqual(libraryExtensions(on), [".pdf", ".docx"]);
  assert.ok(allowedExtensions(on).includes(".webp"));
  assert.equal(sourceState({ mode: "library", resume: { id: 1, name: "a.png" }, capabilities: on }).problem, "unsupported");
});

test("waiting model: image shows the OCR message at once, other files after 10 s, never a percentage", () => {
  assert.equal(OCR_NOTICE_AFTER_MS, 10_000);
  assert.deepEqual(waitingState({ isImage: true, elapsedMs: 0 }), { showOcr: true, seconds: 0 });
  assert.deepEqual(waitingState({ isImage: false, elapsedMs: 9_999 }), { showOcr: false, seconds: 9 });
  assert.deepEqual(waitingState({ isImage: false, elapsedMs: 10_000 }), { showOcr: true, seconds: 10 });
  assert.deepEqual(waitingState({ isImage: true, elapsedMs: 61_900 }), { showOcr: true, seconds: 61 });
  assert.deepEqual(waitingState({ isImage: true, elapsedMs: -5 }), { showOcr: true, seconds: 0 });
  assert.deepEqual(waitingState({ isImage: false, elapsedMs: Number.NaN }), { showOcr: false, seconds: 0 });
  assert.ok(!Object.keys(waitingState({ isImage: true, elapsedMs: 3000 })).some((k) => /percent|progress/i.test(k)));
});

test("parse abort: next() cancels the previous request, dispose() cancels the current one, a settled request is not aborted", () => {
  const abort = createParseAbort();
  const a = abort.next();
  assert.equal(a.aborted, false);
  const b = abort.next();
  assert.equal(a.aborted, true);
  assert.equal(b.aborted, false);
  abort.dispose();
  assert.equal(b.aborted, true);
  assert.equal(abort.next().aborted, true); // after dispose nothing may start
  const c = createParseAbort();
  const s = c.next();
  c.settle(s);
  c.dispose();
  assert.equal(s.aborted, false);
});
