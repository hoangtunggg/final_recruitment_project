// VITE_CV_STUDIO_ENABLED=true turns the CV Studio routes and links on; any other value hides them.
export const CV_STUDIO_ENABLED = import.meta.env.VITE_CV_STUDIO_ENABLED === "true";
// VITE_CV_STUDIO_JD_ENABLED=true (together with the flag above) turns "check my CV against a job" on.
// Runtime checks on top: capabilities `features.job_check` and a 404 `cv_studio_jd_disabled` (see jd-model.js).
export const CV_STUDIO_JD_ENABLED = CV_STUDIO_ENABLED && import.meta.env.VITE_CV_STUDIO_JD_ENABLED === "true";
// VITE_INTERVIEW_HANDOFF_ENABLED=true (together with the CV Studio flag) shows "Luyện phỏng vấn từ kết quả này" and lets
// /interview use `?reviewId=`. Runtime checks on top: capabilities `features.interview_handoff` and the consent purpose.
export const INTERVIEW_HANDOFF_ENABLED = CV_STUDIO_ENABLED && import.meta.env.VITE_INTERVIEW_HANDOFF_ENABLED === "true";
// VITE_CV_STUDIO_SECTION_REVIEW_ENABLED=true turns "Kiểm tra mục này" on (mirror of the backend flag of the same name).
// Runtime checks on top: capabilities `features.section_review` and a 404 `cv_studio_section_review_disabled`.
export const CV_STUDIO_SECTION_REVIEW_ENABLED = CV_STUDIO_ENABLED && import.meta.env.VITE_CV_STUDIO_SECTION_REVIEW_ENABLED === "true";
// VITE_CV_STUDIO_GENERATE_ENABLED=true turns "Gợi ý bullet" / "Gợi ý summary" on. Runtime checks on top: capabilities
// `features.generate` and a 404 `cv_studio_generate_disabled`. "Tạo CV mới" has no flag of its own (no AI, no quota).
export const CV_STUDIO_GENERATE_ENABLED = CV_STUDIO_ENABLED && import.meta.env.VITE_CV_STUDIO_GENERATE_ENABLED === "true";
