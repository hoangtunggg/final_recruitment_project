// Phase 10/12: the picker accepts exactly what capabilities.formats lists (extensions + MIME); .doc is never listed.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { acceptAttribute, checkFile, allowedExtensions, libraryExtensions, problemKey, sourceState } from "../../src/utils/resume-studio/source-model.js";
import { describeStudioError } from "../../src/services/studio-errors.js";

const ids = ["pdf", "docx", "txt", "md", "odt", "rtf"];
const exts = ids.map((id) => `.${id}`);
const all = { formats: ids.map((id) => ({ id, extensions: [`.${id}`], ocr: false })), max_file_bytes: 5 * 1024 * 1024, features: { parse: true } };

test("accept lists every capabilities extension with its MIME, never .doc", () => {
  const tokens = acceptAttribute(all).split(",");
  for (const ext of exts) assert.ok(tokens.includes(ext), ext);
  for (const mime of ["text/plain", "text/markdown", "application/vnd.oasis.opendocument.text", "application/rtf", "text/rtf"]) assert.ok(tokens.includes(mime), mime);
  assert.ok(!tokens.some((t) => t.includes("msword") || t === ".doc"));
});

test("accept follows capabilities: a format that is not listed is not accepted", () => {
  const caps = { ...all, formats: all.formats.filter((f) => f.id !== "rtf") };
  const tokens = acceptAttribute(caps).split(",");
  assert.ok(!tokens.includes(".rtf") && !tokens.includes("application/rtf") && !tokens.includes("text/rtf"));
  assert.ok(tokens.includes(".odt"));
  assert.equal(acceptAttribute({ formats: [{ extensions: [".xyz"] }] }), ".xyz"); // unknown extension: no MIME guess
  assert.equal(acceptAttribute(null), "");
});

test("every new format passes checkFile; .doc is reported as legacy_doc even when upper-case", () => {
  assert.deepEqual(allowedExtensions(all), exts);
  for (const ext of exts) assert.equal(checkFile({ name: `cv${ext}`, size: 100 }, all), null);
  assert.equal(checkFile({ name: "CV.DOC", size: 100 }, all), "legacy_doc");
  assert.equal(checkFile({ name: "cv.exe", size: 100 }, all), "unsupported");
  assert.deepEqual(sourceState({ mode: "upload", file: { name: "cv.doc", size: 5 }, capabilities: all }), { problem: "legacy_doc", ready: false, unavailable: false });
});

test("checkFile and sourceState refuse a format that capabilities do not list", () => {
  const caps = { ...all, formats: all.formats.filter((f) => f.id !== "rtf") };
  assert.equal(checkFile({ name: "cv.rtf", size: 100 }, caps), "unsupported");
  assert.equal(checkFile({ name: "cv.odt", size: 100 }, caps), null);
  assert.equal(sourceState({ mode: "upload", file: { name: "cv.rtf", size: 5 }, capabilities: caps }).problem, "unsupported");
  assert.equal(sourceState({ mode: "upload", file: { name: "cv.doc", size: 5 }, capabilities: caps }).problem, "legacy_doc");
});

test("the CV library offers only PDF and DOCX, even when capabilities list more", () => {
  assert.deepEqual(libraryExtensions(all), [".pdf", ".docx"]);
  assert.deepEqual(libraryExtensions({ formats: [{ extensions: [".docx", ".txt"] }] }), [".docx"]); // still bounded by capabilities
  assert.deepEqual(libraryExtensions(null), []);
  for (const name of ["cv.txt", "cv.md", "cv.odt", "cv.rtf"]) {
    assert.deepEqual(sourceState({ mode: "library", resume: { id: 1, name }, capabilities: all }), { problem: "unsupported", ready: false, unavailable: false }, name);
  }
  assert.equal(sourceState({ mode: "library", resume: { id: 1, name: "CV.DOCX" }, capabilities: all }).ready, true);
  assert.equal(sourceState({ mode: "library", resume: { id: 1, name: "cv.doc" }, capabilities: all }).problem, "legacy_doc");
});

test("each file problem maps to its own message key; legacy_doc has the guidance, not the generic one", () => {
  assert.equal(problemKey("legacy_doc"), "source.legacyDoc");
  assert.equal(problemKey("unsupported"), "source.unsupportedFile");
  assert.equal(problemKey("too_large"), "source.tooLarge");
  assert.equal(problemKey("empty"), "source.emptyFile");
});

test("cv_too_large tells bytes, pages and text/lines apart", () => {
  const key = (limit) => describeStudioError({ status: 413, code: "cv_too_large", details: { limit } }).key;
  assert.equal(key("bytes"), "errors.cvTooLarge");
  assert.equal(key("pages"), "errors.cvTooManyPages");
  assert.equal(key("lines"), "errors.cvTooMuchText");
  assert.equal(key("text"), "errors.cvTooMuchText");
});

test("a server format error carries its reason key (shown on the page as data-key)", () => {
  for (const r of ["legacy_doc", "password_protected", "unsupported_encoding", "embedded_object", "unsupported"]) {
    assert.equal(describeStudioError({ status: 415, code: "cv_invalid_format", details: { reason: r } }).key, `errors.cvInvalidFormat.${r}`);
  }
});

const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const REQUIRED = {
  vi: {
    legacy: [/Lưu dưới dạng/, /DOCX/, /PDF/, /Không dùng trang chuyển đổi online/],
    password_protected: [/bỏ mật khẩu/],
    unsupported_encoding: [/UTF-8/],
  },
  en: {
    legacy: [/Save As/, /DOCX/, /PDF/, /Do not use online converters/],
    password_protected: [/Remove the password/],
    unsupported_encoding: [/UTF-8/],
  },
};

test("legacy .doc and encoding guidance keep their load-bearing facts in vi and en", () => {
  for (const lang of ["vi", "en"]) {
    const j = load(lang);
    for (const re of REQUIRED[lang].legacy) {
      assert.match(j.source.legacyDoc, re, `${lang} source.legacyDoc ${re}`);
      assert.match(j.errors.cvInvalidFormat.legacy_doc, re, `${lang} errors legacy_doc ${re}`);
    }
    for (const re of REQUIRED[lang].password_protected) assert.match(j.errors.cvInvalidFormat.password_protected, re);
    for (const re of REQUIRED[lang].unsupported_encoding) assert.match(j.errors.cvInvalidFormat.unsupported_encoding, re);
    assert.ok(j.errors.cvTooMuchText, `${lang} cvTooMuchText`);
    assert.ok(!/online converter|chuyển đổi online/i.test(j.source.unsupportedFile.replace(/Không dùng[^.]*\./, "")));
  }
});

test("i18n has the legacy and per-reason guidance in vi and en", () => {
  for (const lang of ["vi", "en"]) {
    const j = JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
    assert.ok(j.source.legacyDoc, `${lang} source.legacyDoc`);
    for (const r of ["unsupported", "password_protected", "macro_enabled", "legacy_doc", "unsupported_encoding", "embedded_object"]) assert.ok(j.errors.cvInvalidFormat[r], `${lang} ${r}`);
  }
});
