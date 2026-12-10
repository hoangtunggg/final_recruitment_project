// Phase 10/12: the picker accepts exactly what capabilities.formats lists (extensions + MIME); .doc is never listed.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { acceptAttribute, checkFile, allowedExtensions } from "../../src/utils/resume-studio/source-model.js";
import { sourceState } from "../../src/utils/resume-studio/source-model.js";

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

test("i18n has the legacy and per-reason guidance in vi and en", () => {
  for (const lang of ["vi", "en"]) {
    const j = JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
    assert.ok(j.source.legacyDoc, `${lang} source.legacyDoc`);
    for (const r of ["unsupported", "password_protected", "macro_enabled", "legacy_doc", "unsupported_encoding", "embedded_object"]) assert.ok(j.errors.cvInvalidFormat[r], `${lang} ${r}`);
  }
});
