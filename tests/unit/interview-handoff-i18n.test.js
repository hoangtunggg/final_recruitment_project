import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const locale = (lang, ns) => JSON.parse(read(`i18n/locales/${lang}/${ns}.json`));
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));

const CV = ["components/cv-studio/InterviewHandoffButton.jsx", "components/cv-studio/InterviewHandoffConsent.jsx", "components/cv-studio/ConsentPanel.jsx", "pages/cv-studio/StudioHomePage.jsx"];
const INTERVIEW = ["components/interview/InterviewHandoffNotice.jsx", "components/interview/InterviewHandoffStartLine.jsx", "hooks/useInterviewSetup.js", "services/interviewErrors.js"];
const literals = (files, pattern) => [...new Set(files.flatMap((f) => [...read(f).matchAll(pattern)].map((m) => m[1])))];
const CODES = ["handoff_review_not_found", "handoff_consent_required", "review_stale", "handoff_job_mismatch", "handoff_retry_mismatch", "handoff_check_unavailable", "invalid_handoff"];

test("every handoff.* / consent.handoff* literal used by CV Studio code exists in vi and en", () => {
  const keys = literals(CV, /["'`]((?:handoff\.|consent\.handoff)[A-Za-z.]*)["'`]/g).filter((k) => !k.endsWith("."));
  assert.ok(keys.length >= 8, `only ${keys.length} keys found`);
  for (const lang of ["vi", "en"]) for (const key of keys) assert.equal(typeof get(locale(lang, "cvStudio"), key), "string", `${lang}: ${key}`);
});

test("every handoff.* literal used by interview code exists in vi and en; the 7 error codes are translated", () => {
  const keys = literals(INTERVIEW, /["'`]((?:handoff\.)[A-Za-z.]*)["'`]/g).filter((k) => !k.endsWith("."));
  assert.ok(keys.length >= 8, `only ${keys.length} keys found`);
  for (const lang of ["vi", "en"]) {
    for (const key of keys) assert.equal(typeof get(locale(lang, "interview"), key), "string", `${lang}: ${key}`);
    for (const code of CODES) assert.equal(typeof get(locale(lang, "interview"), `errors.codes.${code}`), "string", `${lang}: ${code}`);
    for (const reason of ["document_changed", "review_version", "no_handoff", "jd_changed"]) assert.equal(typeof get(locale(lang, "interview"), `handoff.reason.${reason}`), "string");
    for (const reason of ["running", "dirty", "document_stale", "jd_stale", "jd_unknown", "review_again"]) assert.equal(typeof get(locale(lang, "cvStudio"), `handoff.reason.${reason}`), "string");
  }
});

test("vi and en have the same handoff keys", () => {
  assert.deepEqual(flat(locale("vi", "cvStudio").handoff).sort(), flat(locale("en", "cvStudio").handoff).sort());
  assert.deepEqual(flat(locale("vi", "interview").handoff).sort(), flat(locale("en", "interview").handoff).sort());
  for (const side of ["vi", "en"]) {
    const c = locale(side, "cvStudio").consent;
    assert.equal(typeof c.handoffGranted, "string");
    assert.equal(typeof c.handoffRevoke, "string");
  }
  assert.deepEqual(Object.keys(locale("vi", "interview").errors.codes).sort(), Object.keys(locale("en", "interview").errors.codes).sort());
});

test("the consent notice states data, retention, providers and the copies the app cannot delete", () => {
  const vi = JSON.stringify(locale("vi", "cvStudio").handoff.consent);
  for (const fact of ["7 ngày", "nhà cung cấp", "không xóa được", "mã kỹ năng", "tối đa 5", "không bắt buộc", "rút đồng ý", "24 giờ", "tùy điều kiện nào đến trước"]) assert.ok(vi.toLowerCase().includes(fact), `vi: ${fact}`);
  const en = JSON.stringify(locale("en", "cvStudio").handoff.consent);
  for (const fact of ["7 days", "providers", "cannot delete", "skill codes", "at most 5", "optional", "withdraw", "24 hours", "whichever comes first"]) assert.ok(en.toLowerCase().includes(fact), `en: ${fact}`);
  assert.doesNotMatch(vi + en, /until you withdraw consent or delete your account|hoặc xóa tài khoản/i);
  for (const key of ["data", "sent", "retention", "copies", "withdraw", "optional"]) {
    assert.equal(typeof locale("vi", "cvStudio").handoff.consent.points[key], "string");
    assert.equal(typeof locale("en", "cvStudio").handoff.consent.points[key], "string");
  }
});

test("no promise to delete every copy; no CV text claim reversed", () => {
  const all = JSON.stringify([locale("vi", "cvStudio").handoff, locale("vi", "interview").handoff, locale("en", "cvStudio").handoff, locale("en", "interview").handoff]).toLowerCase();
  for (const bad of ["xóa mọi bản sao", "xóa toàn bộ bản sao", "xóa hết bản sao", "delete all copies", "delete every copy", "all copies are deleted"]) assert.ok(!all.includes(bad), bad);
  assert.match(locale("vi", "cvStudio").handoff.button, /^Luyện phỏng vấn từ kết quả này$/);
});
