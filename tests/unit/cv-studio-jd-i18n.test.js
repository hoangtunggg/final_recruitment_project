import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const locale = (lang, ns) => JSON.parse(read(`i18n/locales/${lang}/${ns}.json`));
const get = (obj, path) => path.split(".").reduce((o, k) => o?.[k], obj);
const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));

const FILES = [
  "components/cv-studio/JobSourcePicker.jsx", "components/cv-studio/SkillMatchTable.jsx", "components/cv-studio/ReviewFreshness.jsx",
  "components/cv-studio/ReviewPanel.jsx", "components/cv-studio/RewriteDialog.jsx", "pages/cv-studio/StudioHomePage.jsx",
  "pages/cv-studio/StudioDocumentPage.jsx", "pages/public/job-detail/JobDetailHeader.jsx",
];
const literals = (pattern) => [...new Set(FILES.flatMap((f) => [...read(f).matchAll(pattern)].map((m) => m[1])))];

test("every jd.* / rewrite.withJd literal used by the UI exists in vi and en", () => {
  const keys = literals(/["'`]((?:jd\.|rewrite\.withJd)[A-Za-z.]*)["'`]/g);
  assert.ok(keys.length > 15, `only ${keys.length} jd keys found`);
  for (const lang of ["vi", "en"]) for (const key of keys) assert.equal(typeof get(locale(lang, "cvStudio"), key), "string", `${lang}: ${key}`);
});

test("jobDetail.checkCv keys exist in vi and en public.json, parity kept", () => {
  for (const lang of ["vi", "en"]) {
    const jd = locale(lang, "public").jobDetail;
    assert.equal(typeof jd.checkCv, "string");
    assert.equal(typeof jd.checkCvHint, "string");
  }
  assert.equal(locale("vi", "public").jobDetail.checkCv, "Tối ưu CV cho vị trí này");
  assert.deepEqual(flat(locale("vi", "public").jobDetail).sort(), flat(locale("en", "public").jobDetail).sort());
});

test("wording: fit level, status labels, no ATS score", () => {
  const vi = locale("vi", "cvStudio");
  assert.equal(vi.jd.table.strong, "Có bằng chứng");
  assert.equal(vi.jd.table.weak, "Chỉ nhắc tới");
  assert.equal(vi.jd.table.missing, "Không thấy trong CV");
  assert.doesNotMatch(JSON.stringify(vi.jd), /điểm ATS/i);
  assert.doesNotMatch(JSON.stringify(locale("en", "cvStudio").jd), /ATS score/i);
});
