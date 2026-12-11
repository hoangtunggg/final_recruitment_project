// "Kiểm tra mục này": one section of the SAVED CV is reviewed without a score. Pure helpers (no React, no browser APIs).
// A section answer is never a whole-CV review: normalizeSectionReview refuses anything that carries a score.
import { featureOn } from "./apply-flow.js";

export const SECTION_NAMES = Object.freeze([
  "basics", "experience", "projects", "education", "skills", "certifications", "languages", "awards", "custom_sections",
]);

export class SectionShapeError extends Error {
  constructor() {
    super("unexpected section review answer");
    this.name = "SectionShapeError";
    this.code = "ai_bad_response";
  }
}

/** "section:<section>" (= ai-service scope_key). @throws {TypeError} unknown section */
export function sectionScopeKey(section) {
  if (!SECTION_NAMES.includes(section)) throw new TypeError("unknown section");
  return `section:${section}`;
}

/** Body of POST .../review for one section: no job keys. */
export function sectionReviewBody({ revision, uiLanguage, section }) {
  sectionScopeKey(section);
  return { revision, ui_language: uiLanguage, scope: { section, item_id: null } };
}

/** {reviewId, documentRevision, scopeKey, issues, degraded}; score fields are dropped and impact is forced to 0. */
export function normalizeSectionReview(data, scopeKey) {
  const review = data?.review;
  const ok =
    data && typeof data === "object" && data.scope_key === scopeKey && review && typeof review === "object" &&
    review.score_basis === "not_scored" && review.fit_score === null && review.sub_scores === null && Array.isArray(review.issues);
  if (!ok) throw new SectionShapeError();
  return {
    reviewId: data.review_id ?? null,
    documentRevision: data.document_revision ?? null,
    scopeKey,
    issues: review.issues.map((issue) => ({ ...issue, impact: 0 })),
    degraded: Boolean(review.flags?.degraded),
  };
}

/** {show, enabled, reason}: reasons in order consent, contract, dirty, running. */
export function sectionReviewEntry({ flag, capabilities, consentGranted, contractOk, dirty, running, serverOff }) {
  if (!flag || serverOff || !featureOn(capabilities, "section_review")) return { show: false, enabled: false, reason: null };
  const reason = consentGranted !== true ? "consent" : !contractOk ? "contract" : dirty ? "dirty" : running ? "running" : null;
  return { show: true, enabled: reason === null, reason };
}

/** The result belongs to the saved revision on screen. */
export const sectionFresh = (result, revision) => Boolean(result) && result.documentRevision === revision;
