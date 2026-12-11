// CV Studio API calls. Everything goes through the shared interview client (same auth + error type):
//   resume-service  ${API_URL}/resumes/studio/*          consent, documents, stored reviews
//   interview-service ${API_URL}/interviews/cv-studio/*  parse, review, rewrite, quota
//   ai-service (allowlisted) ${API_URL}/interviews/ai/resume/capabilities
// Successful bodies are {success:true, data}; `unwrap` returns `data` (or the body itself when not wrapped).
import {
  aiUrl,
  cvStudioUrl,
  deleteJson,
  getJson,
  postForm,
  postJson,
  putJson,
  studioResumeUrl,
} from "./interviewApiClient";
import { handoffGrantBody } from "../utils/resume-studio/consent-notice.js";
import { isHandoffUnavailable } from "./studio-errors.js";
import { hintsBody } from "../utils/resume-studio/hints-model.js";
import { sectionReviewBody } from "../utils/resume-studio/section-review-model.js";
import { latestJdQuery, prepareJdBody } from "../utils/resume-studio/jd-model";

export const CONSENT_PURPOSE = "cv_studio";
export const HANDOFF_PURPOSE = "interview_handoff";

const unwrap = (body) => (body && typeof body === "object" && "data" in body ? body.data : body);
const id = (value) => encodeURIComponent(value);

export const studioService = {
  /** {contract_version, review_version, max_file_bytes, max_pages, formats:[{id, extensions, ocr}], features} */
  getCapabilities: async (signal) => unwrap(await getJson(aiUrl("resume/capabilities"), signal)),

  /** {purpose, notice_version, granted, granted_at} */
  getConsent: async (signal) => unwrap(await getJson(studioResumeUrl(`consents/${CONSENT_PURPOSE}`), signal)),
  grantConsent: async (noticeVersion, signal) =>
    unwrap(await putJson(studioResumeUrl(`consents/${CONSENT_PURPOSE}`), { notice_version: noticeVersion }, signal)),
  revokeConsent: async (signal) => unwrap(await deleteJson(studioResumeUrl(`consents/${CONSENT_PURPOSE}`), signal)),

  /** Interview handoff consent: {purpose, notice_version, granted, granted_at}, or {available: false} (404 consent_purpose_unavailable). */
  getHandoffConsent: async (signal) => {
    try {
      return unwrap(await getJson(studioResumeUrl(`consents/${HANDOFF_PURPOSE}`), signal));
    } catch (error) {
      if (isHandoffUnavailable(error)) return { available: false };
      throw error;
    }
  },
  grantHandoffConsent: async (noticeVersion, signal) =>
    unwrap(await putJson(studioResumeUrl(`consents/${HANDOFF_PURPOSE}`), handoffGrantBody(noticeVersion), signal)),
  revokeHandoffConsent: async (signal) => unwrap(await deleteJson(studioResumeUrl(`consents/${HANDOFF_PURPOSE}`), signal)),

  /** {limit, used, remaining} */
  getQuota: async (signal) => unwrap(await getJson(cvStudioUrl("quota"), signal)),

  /** Documents of the user, without `content`. */
  listDocuments: async (signal) => unwrap(await getJson(studioResumeUrl("documents"), signal)),
  getDocument: async (documentId, signal) => unwrap(await getJson(studioResumeUrl(`documents/${id(documentId)}`), signal)),
  /** Confirmed parse result -> new document (revision 1). */
  createDocument: async ({ title, sourceResumeId, content, extractionInfo }, signal) =>
    unwrap(
      await postJson(
        studioResumeUrl("documents"),
        {
          title,
          ...(sourceResumeId ? { source_resume_id: sourceResumeId } : {}),
          content,
          extraction_info: extractionInfo,
        },
        signal
      )
    ),
  /** Save an edit on top of `revision`; a stale revision fails with 409 document_revision_conflict. */
  updateDocument: async (documentId, { revision, title, content }, signal) =>
    unwrap(await putJson(studioResumeUrl(`documents/${id(documentId)}`), { revision, title, content }, signal)),
  deleteDocument: async (documentId, signal) => deleteJson(studioResumeUrl(`documents/${id(documentId)}`), signal),
  deleteAllDocuments: async (signal) => deleteJson(studioResumeUrl("documents"), signal),

  /** Stored review of the saved document: {review..., document_stale, jd_status} or null when none. */
  getLatestReview: async (documentId, { uiLanguage, jdHash = "" } = {}, signal) => {
    const query = new URLSearchParams({ jd_hash: jdHash, ui_language: uiLanguage });
    try {
      return unwrap(await getJson(studioResumeUrl(`documents/${id(documentId)}/reviews/latest?${query}`), signal));
    } catch (error) {
      if (error?.code === "review_not_found" || (error?.status === 404 && !error?.code)) return null;
      throw error;
    }
  },

  /** Stored review for one JD (job_id or jd_hash): {review..., document_stale, jd_status} or null when none. */
  getLatestJdReview: async (documentId, { jobId, jdHash, uiLanguage }, signal) => {
    const query = latestJdQuery({ jobId, jdHash, uiLanguage });
    try {
      return unwrap(await getJson(cvStudioUrl(`documents/${id(documentId)}/reviews/latest?${query}`), signal));
    } catch (error) {
      if (error?.code === "review_not_found") return null;
      throw error;
    }
  },

  /** Prepares a JD: {jobId} (free when ready) or {jdText} (1 quota unit) -> {jd_structured, job_id, jd_hash, degraded}. */
  prepareJd: async ({ jobId, jdText }, signal) =>
    unwrap(await postJson(cvStudioUrl("jd"), prepareJdBody({ jobId, jdText }), signal)),

  /** multipart `file` -> {resume, extraction_info, field_confidence, warnings, unassigned_lines, flags, metadata} */
  parseResume: async (file, signal) => {
    const form = new FormData();
    form.append("file", file);
    return unwrap(await postForm(cvStudioUrl("parse"), form, signal));
  },
  /** Runs (or returns the cached) review of the SAVED revision: {review_id, document_revision, review, jd_hash?, job_id?}. `jd` = jdRequestBody(selection). */
  reviewDocument: async (documentId, { revision, uiLanguage }, jd = {}, signal) =>
    unwrap(
      await postJson(cvStudioUrl(`documents/${id(documentId)}/review`), { revision, ui_language: uiLanguage, ...jd }, signal)
    ),
  /** One section of the SAVED revision, no score: {review_id, document_revision, review, scope_key, ...}. 1 quota unit unless cached. */
  reviewSection: async (documentId, { revision, uiLanguage, section }, signal) =>
    unwrap(
      await postJson(cvStudioUrl(`documents/${id(documentId)}/review`), sectionReviewBody({ revision, uiLanguage, section }), signal)
    ),
  /** Writing hints for the SAVED revision, found by rules (no AI text, no quota, nothing stored): {document_revision, hints_version, hints}. */
  hints: async (documentId, { revision }, signal) =>
    unwrap(await postJson(cvStudioUrl(`documents/${id(documentId)}/hints`), hintsBody({ revision }), signal)),
  /** One bullet rewrite of the SAVED revision: {variant, suggestion_status, reason_code, message, metadata}. */
  rewriteBullet: async (documentId, { revision, target, uiLanguage }, jd = {}, signal) =>
    unwrap(
      await postJson(
        cvStudioUrl(`documents/${id(documentId)}/rewrite`),
        { revision, target, ui_language: uiLanguage, ...jd },
        signal
      )
    ),
};

export default studioService;
