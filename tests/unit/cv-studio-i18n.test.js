import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACTIONS, describeStudioError } from "../../src/services/studio-errors.js";

const load = (lang) => JSON.parse(readFileSync(new URL(`../../src/i18n/locales/${lang}/cvStudio.json`, import.meta.url), "utf8"));
const flat = (obj, prefix = "") =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const vi = load("vi");
const en = load("en");

test("vi and en have the same keys", () => {
  assert.deepEqual(flat(vi).sort(), flat(en).sort());
});

test("every error descriptor key exists in both languages", () => {
  const cases = [
    [401], [404, "cv_studio_disabled"], [403, "consent_required"], [409, "document_revision_conflict", { current_revision: 2 }],
    [409, "document_revision_conflict"], [409, "notice_version_outdated"], [413, "document_too_large"], [413, "cv_too_large", { limit: "bytes" }],
    [413, "cv_too_large", { limit: "pages" }], [415, "cv_invalid_format", { reason: "unsupported" }], [415, "cv_invalid_format", { reason: "password_protected" }],
    [415, "cv_invalid_format", { reason: "macro_enabled" }], [422, "not_a_resume"], [422, "cv_unreadable"], [422, "invalid_request"],
    [429, "cv_studio_quota_exceeded"], [503, "consent_unavailable"], [503, "contract_version_mismatch"], [503, "resume_busy"], [502, "upstream_response_too_large"],
    [504], [404], [500], [404, "document_not_found"], [404, "review_not_found"], [400, "invalid_document"], [404, "document_limit_reached"],
    [409, "jd_processing"], [409, "jd_not_ready"], [404, "job_not_available"], [503, "job_unavailable"], [503, "review_unavailable"], [400, "invalid_jd"],
    [404, "cv_studio_jd_disabled"], [422, "job_description_too_long"], [422, "job_description_too_short"],
  ];
  const valid = new Set(Object.values(ACTIONS));
  const keys = new Set(flat(vi));
  for (const [status, code, details] of cases) {
    const d = describeStudioError(Object.assign(new Error("x"), { status, code, details }));
    assert.ok(keys.has(d.key), `missing ${d.key} for ${status} ${code}`);
    assert.ok(valid.has(d.action));
  }
});

test("wording rules: fit level, no ATS score, no percent on confidence labels", () => {
  assert.equal(vi.review.title, "Mức độ phù hợp");
  assert.doesNotMatch(JSON.stringify(vi), /điểm ATS/i);
  assert.doesNotMatch(JSON.stringify(en), /ATS score/i);
  for (const label of Object.values({ ...vi.confidence, note: "" })) assert.doesNotMatch(label, /%/);
  assert.deepEqual(Object.keys(vi.confidence).slice(0, 4), ["exact_match", "normalized_match", "needs_review", "missing"]);
  assert.match(vi.consent.points.masking, /có thể sót/);
});

import { readdirSync } from "node:fs";

test("every parse warning code of the phase-03 contract has a label in both languages (L4)", () => {
  const codes = [
    "name_not_detected", "field_not_grounded", "invalid_date", "invalid_link", "language_uncertain", "layout_uncertain",
    "floating_text_order", "image_text_not_read", "glyphs_dropped", "content_not_read", "hidden_text_dropped", "limit_reached", "injection_blocked",
  ];
  for (const bundle of [vi, en]) for (const code of codes) assert.ok(bundle.confirm.warningCodes[code], code);
});

test("every literal t(\"...\") key used by the CV Studio screens exists in both languages", () => {
  const dirs = ["../../src/components/cv-studio/", "../../src/pages/cv-studio/"];
  const keys = new Set();
  for (const dir of dirs) {
    for (const name of readdirSync(new URL(dir, import.meta.url))) {
      if (!/\.(jsx?|js)$/.test(name)) continue;
      const source = readFileSync(new URL(dir + name, import.meta.url), "utf8");
      for (const m of source.matchAll(/\bt\(\s*"([A-Za-z0-9_.]+)"/g)) keys.add(m[1]);
    }
  }
  const have = new Set(flat(vi));
  assert.ok(keys.size > 100);
  for (const key of keys) {
    assert.ok(have.has(key), `vi is missing ${key}`);
    assert.ok(new Set(flat(en)).has(key), `en is missing ${key}`);
  }
});

const REWRITE_REASON_CODES = [
  "target_not_bullet", "target_not_found", "contains_pii", "too_short", "too_long", "has_brackets", "injection", "uncertain_claim",
  "llm_error", "budget", "no_candidate", "duplicate_ref", "unknown_token", "duplicate_placeholder", "placeholder_position",
  "same_as_original", "removed_limiter", "added_number", "added_skill", "added_result", "lost_limiter", "lost_proper_noun",
  "changed_meaning", "rewording_disabled", "unsafe_value", "invalid_suggestion", "apply_failed", "over_limit",
];

test("every phase-04 rewrite reason code has a vi and en label, and no other key is left (L4)", () => {
  for (const bundle of [vi, en]) {
    assert.deepEqual(Object.keys(bundle.rewrite.reasons).sort(), [...REWRITE_REASON_CODES].sort());
    for (const code of REWRITE_REASON_CODES) assert.ok(bundle.rewrite.reasons[code].trim().length > 5, code);
    assert.ok(bundle.rewrite.unavailable); // generic label for an unknown code
  }
});
