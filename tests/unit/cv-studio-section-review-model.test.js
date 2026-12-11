import assert from "node:assert/strict";
import { test } from "node:test";
import {
  SECTION_NAMES, SectionShapeError, normalizeSectionReview, sectionFresh, sectionReviewBody, sectionReviewEntry, sectionScopeKey,
} from "../../src/utils/resume-studio/section-review-model.js";
import { normalizeReview } from "../../src/services/studio-review-shape.js";
import { studioKeysFor } from "../../src/services/studio-query-keys.js";

const answer = (patch = {}, review = {}) => ({
  review_id: "r1", document_revision: 3, jd_hash: "", job_id: null, scope_key: "section:skills",
  review: {
    fit_score: null, sub_scores: null, skill_matches: [{ x: 1 }], interview_handoff: null, score_basis: "not_scored",
    flags: { degraded: false }, issues: [{ id: "i1", impact: 4.5, message: "m" }], ...review,
  },
  ...patch,
});

test("scope key and body: 9 sections, item_id null, no JD keys", () => {
  assert.equal(SECTION_NAMES.length, 9);
  for (const s of SECTION_NAMES) {
    assert.equal(sectionScopeKey(s), `section:${s}`);
    assert.deepEqual(sectionReviewBody({ revision: 2, uiLanguage: "vi", section: s }), {
      revision: 2, ui_language: "vi", scope: { section: s, item_id: null },
    });
  }
  assert.throws(() => sectionScopeKey("hobbies"), TypeError);
  assert.throws(() => sectionReviewBody({ revision: 1, uiLanguage: "vi", section: "x" }), TypeError);
});

test("normalizeSectionReview forces impact 0 and keeps no score fields", () => {
  const out = normalizeSectionReview(answer(), "section:skills");
  assert.deepEqual(Object.keys(out).sort(), ["degraded", "documentRevision", "issues", "reviewId", "scopeKey"]);
  assert.equal(out.issues[0].impact, 0);
  assert.equal(out.issues[0].message, "m");
  assert.equal(out.documentRevision, 3);
  assert.equal(out.degraded, false);
  assert.equal(normalizeSectionReview(answer({}, { flags: { degraded: true } }), "section:skills").degraded, true);
});

test("normalizeSectionReview throws SectionShapeError for anything that is not a section answer", () => {
  const bad = [
    answer({ scope_key: "section:basics" }), answer({ scope_key: undefined }), answer({}, { score_basis: "with_jd" }),
    answer({}, { score_basis: "resume_only", fit_score: 55 }), answer({}, { fit_score: 10 }), answer({}, { sub_scores: { a: 1 } }),
    answer({ review: null }), null, "x", answer({}, { issues: "no" }),
  ];
  for (const data of bad) assert.throws(() => normalizeSectionReview(data, "section:skills"), SectionShapeError);
  assert.equal(new SectionShapeError().code, "ai_bad_response");
});

test("normalizeReview (whole CV) returns null for a not_scored answer and is unchanged otherwise", () => {
  assert.equal(normalizeReview(answer()), null);
  const scored = { review_id: "r", document_revision: 1, review: { score_basis: "resume_only", fit_score: 60, flags: {} } };
  assert.equal(normalizeReview(scored).result.fit_score, 60);
});

const base = { flag: true, capabilities: { features: { section_review: true } }, consentGranted: true, contractOk: true, dirty: false, running: false, serverOff: false };
test("sectionReviewEntry: hidden cases and reason order", () => {
  const hidden = [{ flag: false }, { capabilities: null }, { capabilities: { features: {} } }, { capabilities: { features: { section_review: "true" } } }, { serverOff: true }];
  for (const patch of hidden) assert.equal(sectionReviewEntry({ ...base, ...patch }).show, false);
  assert.deepEqual(sectionReviewEntry(base), { show: true, enabled: true, reason: null });
  const all = { consentGranted: false, contractOk: false, dirty: true, running: true };
  const order = ["consent", "contract", "dirty", "running"];
  for (const [i, reason] of order.entries()) {
    const patch = Object.fromEntries(order.slice(i).map((r) => [Object.keys(all)[order.indexOf(r)], all[Object.keys(all)[order.indexOf(r)]]]));
    const e = sectionReviewEntry({ ...base, ...patch });
    assert.deepEqual([e.show, e.enabled, e.reason], [true, false, reason]);
  }
  assert.equal(sectionReviewEntry({ ...base, consentGranted: undefined }).reason, "consent");
});

test("sectionFresh compares the revision; keys never share a prefix with the whole-CV review", () => {
  assert.equal(sectionFresh({ documentRevision: 3 }, 3), true);
  assert.equal(sectionFresh({ documentRevision: 2 }, 3), false);
  assert.equal(sectionFresh(null, 3), false);
  const keys = studioKeysFor("u1");
  const sec = keys.sectionReview("d1", "vi", "section:skills");
  assert.deepEqual(sec, ["cv-studio", "u1", "section-review", "d1", "vi", "section:skills"]);
  const rev = keys.review("d1", "vi");
  assert.notEqual(sec[2], rev[2]);
  assert.notDeepEqual(sec.slice(0, 3), rev.slice(0, 3));
  assert.notEqual(studioKeysFor("u2").sectionReview("d1", "vi", "section:skills")[1], "u1");
});
