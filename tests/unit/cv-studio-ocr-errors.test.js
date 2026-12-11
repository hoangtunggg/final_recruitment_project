// Phase 11 FE-A: OCR error reasons have their own messages; i18n parity for the new keys.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ACTIONS, describeStudioError, isStudioRetryable } from "../../src/services/studio-errors.js";

const err = (status, code, details) => Object.assign(new Error("x"), { status, code, details });
const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const get = (o, path) => path.split(".").reduce((n, k) => n?.[k], o);

test("cv_unreadable maps ocr_failed and ocr_timeout to their own keys, other reasons keep the generic one", () => {
  assert.equal(describeStudioError(err(422, "cv_unreadable", { reason: "ocr_failed" })).key, "errors.cvUnreadableOcr.failed");
  assert.equal(describeStudioError(err(422, "cv_unreadable", { reason: "ocr_timeout" })).key, "errors.cvUnreadableOcr.timeout");
  assert.equal(describeStudioError(err(422, "cv_unreadable", { reason: "ocr_failed" })).action, ACTIONS.CHOOSE_OTHER_FILE);
  assert.equal(describeStudioError(err(422, "cv_unreadable", { reason: "ocr_timeout" })).action, ACTIONS.CHOOSE_OTHER_FILE);
  for (const details of [undefined, {}, { reason: "too_short" }, { reason: "ocr_other" }]) {
    assert.equal(describeStudioError(err(422, "cv_unreadable", details)).key, "errors.cvUnreadable");
  }
});

test("cv_too_large with limit=pixels has its own key", () => {
  const d = describeStudioError(err(413, "cv_too_large", { limit: "pixels" }));
  assert.equal(d.key, "errors.cvImageTooLarge");
  assert.equal(d.action, ACTIONS.CHOOSE_OTHER_FILE);
  assert.equal(describeStudioError(err(413, "cv_too_large", { limit: "bytes" })).key, "errors.cvTooLarge");
});

test("resume_busy keeps its own message and is retryable", () => {
  const e = err(503, "resume_busy");
  assert.equal(describeStudioError(e).key, "errors.busy");
  assert.equal(describeStudioError(e).action, ACTIONS.RETRY);
  assert.equal(isStudioRetryable(e), true);
});

test("new keys exist in vi and en and differ between languages", () => {
  const keys = [
    "source.ocrGuideTitle", "source.ocrGuide", "source.imageNote", "source.waitingOcr", "source.waitedSeconds", "confirm.ocrNotice", "confirm.lowOcrBadge",
    "confirm.warningCodes.low_ocr_confidence", "confirm.warningCodes.hidden_text_suspected", "errors.cvUnreadableOcr.failed", "errors.cvUnreadableOcr.timeout",
    "errors.cvImageTooLarge", "errors.busy",
  ];
  for (const k of keys) {
    const vi = get(load("vi"), k);
    const en = get(load("en"), k);
    assert.ok(vi && en, k);
    assert.notEqual(vi, en, k);
  }
  assert.match(get(load("vi"), "source.waitedSeconds"), /\{\{seconds\}\}/);
  assert.match(get(load("en"), "source.ocrGuide"), /\{\{pages\}\}/);
  assert.doesNotMatch(get(load("en"), "source.waitingOcr"), /%/);
});
