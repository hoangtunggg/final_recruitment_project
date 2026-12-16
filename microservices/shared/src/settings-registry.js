// Registry of the settings an admin can change at runtime (spec 021, data-model.md "Registry khoa P1").
// One entry per key. The same list serves three readers: user-service (validates what the admin saves), the runtime
// reader (env name + default for the fallback) and the admin screen (type, range, group).
//   key     dotted name; the dot is what keeps these rows apart from the six legacy tab rows in system_settings
//   type    bool | int | number | enum | weights | status_options (a list of the 9 application statuses with label / order / visible) | catalog_version
//   min/max inclusive bounds of int / number
//   default value used when neither the UI nor the env gives one (`weights`: an object, always cloned on read)
//   env     name of the env variable that holds the value today (null = none)
//   public  true = the browser may read it through GET /api/settings/public (feature flags only)
//   parent  key of a bool flag that must be on for this one to count as on
//   allowed (enum only) the accepted values; an enum default of "" (no value) is allowed, see notice() below
//   managed true = set by code, never through PUT / reset of /settings/runtime (the admin screen shows it read-only)
const SCORING_DEFAULTS = {
  importance_weight: { required: 2, nice_to_have: 1 },
  factor: { strong: 1, weak: 0.4, missing: 0 },
  group_weight: { skills: 60, experience: 20, education: 10, other: 10 },
};

// Consent notice versions (spec 021 US5, FR-017). `allowed` = the versions whose text exists in the code, so the admin can only pick a
// text that is really there: the FE pins the same versions in src/utils/resume-studio/consent-notice.js (a unit test compares the two).
// A new text version is a code change: add its id here and to the FE in the same commit. "" = no notice, the purpose is unavailable
// (the legacy meaning of an empty env), so it is a valid default but never a value the admin can save.
//   screening: the 022 text and its env do not exist yet; 2026-12-15 is the version spec 022 T018 pins for it.
const notice = (key, env, allowed, fallback) => ({ key, group: "consent", type: "enum", allowed: Object.freeze([...allowed]), default: fallback, env, public: false, parent: null });

// Application statuses (spec 021 US7, FR-021). The 9 codes are fixed: they sit in the CHECK of the `applications` table, in application-service's
// `allowedStatus` and in the events, so the admin can only rename, reorder and hide them. `pending` (set on apply) and `withdrawn` (set when the
// candidate withdraws) can never be hidden. Default labels are the ones in the FE i18n (common.json enums.applicationStatus; a unit test compares).
//   value = [{ code, label_vi, label_en, order (1..9, each once), visible }], every code exactly once; label = 1..STATUS_LABEL_MAX characters
const APPLICATION_STATUS_CODES = Object.freeze(["pending", "under_review", "shortlisted", "interview_scheduled", "interviewed", "offered", "accepted", "rejected", "withdrawn"]);
const ALWAYS_VISIBLE_STATUSES = Object.freeze(["pending", "withdrawn"]);
const STATUS_LABEL_MAX = 60;
const STATUS_LABELS = {
  pending: ["Chờ xử lý", "Pending"], under_review: ["Đang xem xét", "Under review"], shortlisted: ["Vào danh sách rút gọn", "Shortlisted"],
  interview_scheduled: ["Đã lên lịch phỏng vấn", "Interview scheduled"], interviewed: ["Đã phỏng vấn", "Interviewed"], offered: ["Đã gửi đề nghị", "Offer sent"],
  accepted: ["Đã chấp nhận", "Accepted"], rejected: ["Bị từ chối", "Rejected"], withdrawn: ["Đã rút đơn", "Withdrawn"],
};
const STATUS_OPTIONS_DEFAULT = APPLICATION_STATUS_CODES.map((code, index) => ({ code, label_vi: STATUS_LABELS[code][0], label_en: STATUS_LABELS[code][1], order: index + 1, visible: true }));

// Skill catalog (spec 021 US6). `skill_catalog.enabled` is the switch for sending the published catalog to ai-service with each JD
// extraction; it stays off until ai-service accepts the `skill_catalog` field (that service rejects fields it does not know).
// `skills.catalog_version` is the id (sha256) of the published catalog version, "" before the first one. It is `managed`: publishing in
// user-service writes it (with a history row) in the same transaction as the version row, so it can never name an unpublished version.
const CATALOG_VERSION_PATTERN = /^[0-9a-f]{64}$/;

const flag = (key, env, { parent = null, isPublic = true } = {}) => ({ key, group: "flags", type: "bool", default: false, env, public: isPublic, parent });
const limit = (key, env, max, fallback) => ({ key, group: "limits", type: "int", min: 0, max, default: fallback, env, public: false, parent: null });

const SETTINGS_REGISTRY = Object.freeze([
  flag("cv_studio.enabled", "CV_STUDIO_ENABLED"),
  flag("cv_studio.jd.enabled", "CV_STUDIO_JD_ENABLED", { parent: "cv_studio.enabled" }),
  flag("cv_studio.jd_worker.enabled", "CV_STUDIO_JD_WORKER_ENABLED", { parent: "cv_studio.enabled", isPublic: false }),
  flag("cv_studio.section_review.enabled", "CV_STUDIO_SECTION_REVIEW_ENABLED", { parent: "cv_studio.enabled" }),
  flag("cv_studio.hints.enabled", "CV_STUDIO_HINTS_ENABLED", { parent: "cv_studio.enabled" }),
  flag("interview.handoff.enabled", "INTERVIEW_HANDOFF_ENABLED", { parent: "cv_studio.enabled" }),
  flag("screening.enabled", "SCREENING_ENABLED"),
  flag("skill_catalog.enabled", "SKILL_CATALOG_ENABLED", { isPublic: false }),
  limit("cv_studio.daily_limit", "CV_STUDIO_DAILY_LIMIT", 500, 30),
  limit("cv_studio.jd_worker.daily_limit", "CV_STUDIO_JD_WORKER_DAILY_LIMIT", 5000, 250),
  limit("interview.daily_limit", "INTERVIEW_DAILY_LIMIT", 100, 3),
  limit("interview.helper_daily_limit", "INTERVIEW_HELPER_DAILY_LIMIT", 5000, 300),
  limit("screening.company_daily_limit", "SCREENING_COMPANY_DAILY_LIMIT", 5000, 200),
  notice("consent.cv_studio.notice_version", "CV_STUDIO_NOTICE_VERSION", ["v1"], "v1"),
  notice("consent.interview_handoff.notice_version", "INTERVIEW_HANDOFF_NOTICE_VERSION", ["handoff-v1"], ""),
  notice("consent.screening.notice_version", null, ["2026-12-15"], ""),
  { key: "skills.catalog_version", group: "skills", type: "catalog_version", default: "", env: null, public: false, parent: null, managed: true },
  { key: "scoring.defaults", group: "scoring", type: "weights", default: SCORING_DEFAULTS, env: null, public: false, parent: null },
  { key: "applications.status_options", group: "applications", type: "status_options", default: STATUS_OPTIONS_DEFAULT, env: null, public: false, parent: null },
].map((definition) => Object.freeze(definition)));

const BY_KEY = new Map(SETTINGS_REGISTRY.map((definition) => [definition.key, definition]));
const getDefinition = (key) => BY_KEY.get(key);
// Defaults are returned by copy: `weights` is an object and callers must not be able to edit the registry through it.
const defaultOf = (definition) => structuredClone(definition.default);

module.exports = { SETTINGS_REGISTRY, getDefinition, defaultOf, APPLICATION_STATUS_CODES, ALWAYS_VISIBLE_STATUSES, STATUS_LABEL_MAX, CATALOG_VERSION_PATTERN };
