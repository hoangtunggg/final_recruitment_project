// Answers of ai-service POST /api/resume/hints for the BE tests (fixed texts only, no CV text).
const T = (vi, en) => ({ vi, en });
const bullet = (code, bulletId = "b_1") => ({
  code, target: { section: "experience", item_id: "exp_1", bullet_id: bulletId, field: "text" },
  message: T("Thông điệp cố định", "A fixed message"), example: null,
});
const summary = (code) => ({
  code, target: { section: "basics", item_id: null, bullet_id: null, field: "summary" },
  message: T("Thông điệp cố định", "A fixed message"), example: T("[Chức danh] với [số] năm", "[Job title] with [number] years"),
});
const item = { code: "item_no_result", target: { section: "projects", item_id: "prj_1", bullet_id: null, field: "bullets" }, message: T("x", "y"), example: null };
const VERSION = "hints.v1|rules=rules.v5|skills=0123456789ab";
const READY = { hints_version: VERSION, hints: [summary("summary_no_years"), bullet("bullet_weak_verb"), item] };
const CODES = ["bullet_first_person", "bullet_weak_verb", "bullet_no_action_verb", "bullet_no_number", "bullet_too_long", "item_no_result",
  "summary_missing", "summary_no_title", "summary_no_years", "summary_no_skills"];

module.exports = { READY, VERSION, CODES, bullet, summary, item };
