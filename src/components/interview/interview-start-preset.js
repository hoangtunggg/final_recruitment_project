// What the setup form starts with, besides the defaults: the level that fits the job, or an earlier interview to repeat.
import { LEVEL_IDS, TRACK_IDS } from "./interview-constants.js";

const LEVEL_BY_EXPERIENCE = {
  "entry level": "fresher",
  "mid level": "middle",
  "senior level": "senior",
  lead: "senior",
  manager: "senior",
};

/** Interview level for a job (its `type` / `experience` as stored by the job form); null = unknown, keep the default. */
export const levelForJob = (job) => {
  if (String(job?.type ?? "").trim().toLowerCase() === "internship") return "fresher";
  return LEVEL_BY_EXPERIENCE[String(job?.experience ?? "").trim().toLowerCase()] ?? null;
};

/** Link "practise again" of a past interview: same job when it had one, and the same track and level. */
export const practiceAgainLink = (item) => ({
  to: item.job_id ? `/interview?jobId=${encodeURIComponent(item.job_id)}` : "/interview",
  state: { practice: { track: item.track, level: item.level } },
});

/** Reads that link's state; values the form does not offer are ignored. */
export const readPreset = (state) => ({
  track: TRACK_IDS.includes(state?.practice?.track) ? state.practice.track : "",
  level: LEVEL_IDS.includes(state?.practice?.level) ? state.practice.level : null,
});
