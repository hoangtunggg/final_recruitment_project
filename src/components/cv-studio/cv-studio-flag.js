// Feature flags of CV Studio and the interview handoff (spec 021 US4). Two sources, runtime first:
//   runtime  GET /api/settings/public, asked once when the app starts (RuntimeFlagsContext): what the admin set on the settings page,
//            so a flag can be switched on or off without building the front end again.
//   build    the VITE_* values of this build: used for every flag the runtime answer does not give (API down, slower than 2 s,
//            not a flag object, a value that is not a boolean). This is the behaviour the front end had before spec 021.
// A flag is on when its source says so AND CV Studio itself is on (the same parent rule the backend applies).
// Pages read the result through useFeatureFlags(); resolveFlags is the pure rule and needs no browser (unit tested).
import { useContext, useMemo } from "react";
import { RuntimeFlagsContext } from "../../context/runtime-flags-context.js";

// UPPER_CASE name used in the pages -> name of the same flag in the answer of GET /api/settings/public.
// Build variable of each flag: VITE_<name>, e.g. VITE_CV_STUDIO_JD_ENABLED=true.
const RUNTIME_NAMES = Object.freeze({
  CV_STUDIO_ENABLED: "cv_studio", // CV Studio routes and links
  CV_STUDIO_JD_ENABLED: "cv_studio_jd", // "check my CV against a job"; runtime checks on top: capabilities `features.job_check`, 404 `cv_studio_jd_disabled`
  INTERVIEW_HANDOFF_ENABLED: "interview_handoff", // "Luyện phỏng vấn từ kết quả này" and `?reviewId=`; capabilities `features.interview_handoff` + the consent purpose
  CV_STUDIO_SECTION_REVIEW_ENABLED: "cv_studio_section_review", // "Kiểm tra mục này"; capabilities `features.section_review`, 404 `cv_studio_section_review_disabled`
  CV_STUDIO_HINTS_ENABLED: "cv_studio_hints", // "Gợi ý cách viết": capabilities `features.hints`, the consent, 404 `cv_studio_hints_disabled`; no quota, nothing written to the CV
});
export const FLAG_NAMES = Object.freeze(Object.keys(RUNTIME_NAMES));
const PARENT = "CV_STUDIO_ENABLED";

/** The flags of this build from an env-like object ({ VITE_<name>: text }): on only for the exact text "true", no parent rule yet. */
export const buildFlagsFrom = (env) => Object.fromEntries(FLAG_NAMES.map((name) => [name, env?.[`VITE_${name}`] === "true"]));

// Written out variable by variable: Vite replaces each `import.meta.env.VITE_X` with the value of the build, while a bare
// `import.meta.env` would embed every VITE_* variable of the build in the bundle. Under node --test there is no import.meta.env, the read
// throws and the build flags are all off.
function readBuildEnv() {
  try {
    return {
      VITE_CV_STUDIO_ENABLED: import.meta.env.VITE_CV_STUDIO_ENABLED,
      VITE_CV_STUDIO_JD_ENABLED: import.meta.env.VITE_CV_STUDIO_JD_ENABLED,
      VITE_INTERVIEW_HANDOFF_ENABLED: import.meta.env.VITE_INTERVIEW_HANDOFF_ENABLED,
      VITE_CV_STUDIO_SECTION_REVIEW_ENABLED: import.meta.env.VITE_CV_STUDIO_SECTION_REVIEW_ENABLED,
      VITE_CV_STUDIO_HINTS_ENABLED: import.meta.env.VITE_CV_STUDIO_HINTS_ENABLED,
    };
  } catch {
    return {};
  }
}
export const BUILD_FLAGS = Object.freeze(buildFlagsFrom(readBuildEnv()));

/**
 * @param {Record<string, boolean>} build   flags of the build, UPPER_CASE names (BUILD_FLAGS)
 * @param {Record<string, boolean>|null} runtime  `flags` of GET /api/settings/public, or null when it could not be read
 * @returns {Record<string, boolean>} every name in FLAG_NAMES with its final value. The runtime value wins for each flag it gives
 *   as a boolean (also when it turns a flag ON that the build has off); otherwise the build value counts.
 */
export function resolveFlags(build, runtime) {
  const answer = runtime !== null && typeof runtime === "object" ? runtime : {};
  const pick = (name) => (typeof answer[RUNTIME_NAMES[name]] === "boolean" ? answer[RUNTIME_NAMES[name]] : build?.[name] === true);
  const studio = pick(PARENT);
  return Object.fromEntries(FLAG_NAMES.map((name) => [name, name === PARENT ? studio : studio && pick(name)]));
}

/** The resolved flags for the page (+ `loaded`: false until the runtime answer or its fallback is known). */
export function useFeatureFlags() {
  const { runtime, loaded } = useContext(RuntimeFlagsContext);
  return useMemo(() => ({ ...resolveFlags(BUILD_FLAGS, runtime), loaded }), [runtime, loaded]);
}
