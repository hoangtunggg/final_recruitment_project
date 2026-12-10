// The first-question request of an interview. Pure module (no React, no browser APIs besides crypto).
import { isUuid } from "../../utils/interview-handoff/handoff-entry.js";

// ai-service wants 8-128 chars of [A-Za-z0-9_-]; randomUUID is only missing on insecure origins.
export const newSessionId = () =>
  `web-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`}`;

/**
 * Body of POST /interviews/ai/start from the session data `S`. `handoff_review_id` is added only for a valid uuid;
 * the handoff itself (topics, skills) is never sent: the backend builds it from the stored review.
 */
export const buildStartBody = (S) => ({
  session_id: S.sid,
  track: S.track,
  level: S.level,
  duration_minutes: S.duration,
  cv_profile: S.cv,
  jd_profile: S.jd,
  // The FSD job (id + title for the history list); interview-service keeps both, ai-service never sees them.
  ...(S.jobId ? { job_id: S.jobId, job_title: S.jobTitle } : {}),
  ...(isUuid(S.handoffReviewId) ? { handoff_review_id: S.handoffReviewId } : {}),
});
