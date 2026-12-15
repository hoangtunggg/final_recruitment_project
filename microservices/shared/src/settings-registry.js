// Registry of the settings an admin can change at runtime (spec 021, data-model.md "Registry khoa P1").
// One entry per key. The same list serves three readers: user-service (validates what the admin saves), the runtime
// reader (env name + default for the fallback) and the admin screen (type, range, group).
//   key     dotted name; the dot is what keeps these rows apart from the six legacy tab rows in system_settings
//   type    bool | int | number | enum | weights
//   min/max inclusive bounds of int / number
//   default value used when neither the UI nor the env gives one (`weights`: an object, always cloned on read)
//   env     name of the env variable that holds the value today (null = none)
//   public  true = the browser may read it through GET /api/settings/public (feature flags only)
//   parent  key of a bool flag that must be on for this one to count as on
//   allowed (enum only) the accepted values; an enum default of "" (no value) is allowed, see notice() below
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
  limit("cv_studio.daily_limit", "CV_STUDIO_DAILY_LIMIT", 500, 30),
  limit("cv_studio.jd_worker.daily_limit", "CV_STUDIO_JD_WORKER_DAILY_LIMIT", 5000, 250),
  limit("interview.daily_limit", "INTERVIEW_DAILY_LIMIT", 100, 3),
  limit("interview.helper_daily_limit", "INTERVIEW_HELPER_DAILY_LIMIT", 5000, 300),
  limit("screening.company_daily_limit", "SCREENING_COMPANY_DAILY_LIMIT", 5000, 200),
  notice("consent.cv_studio.notice_version", "CV_STUDIO_NOTICE_VERSION", ["v1"], "v1"),
  notice("consent.interview_handoff.notice_version", "INTERVIEW_HANDOFF_NOTICE_VERSION", ["handoff-v1"], ""),
  notice("consent.screening.notice_version", null, ["2026-12-15"], ""),
  { key: "scoring.defaults", group: "scoring", type: "weights", default: SCORING_DEFAULTS, env: null, public: false, parent: null },
].map((definition) => Object.freeze(definition)));

const BY_KEY = new Map(SETTINGS_REGISTRY.map((definition) => [definition.key, definition]));
const getDefinition = (key) => BY_KEY.get(key);
// Defaults are returned by copy: `weights` is an object and callers must not be able to edit the registry through it.
const defaultOf = (definition) => structuredClone(definition.default);

module.exports = { SETTINGS_REGISTRY, getDefinition, defaultOf };
