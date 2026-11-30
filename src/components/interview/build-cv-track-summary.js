// Plain-text summary of a parsed CV (cv_profile from ai-service) for track detection: skill names, then each
// experience (role, tech, summary) and project (name, tech, summary). No contact data is in a cv_profile.
const clip = (value) => String(value ?? "").trim();

const line = (head, tech, summary) =>
  [clip(head), (tech || []).map(clip).filter(Boolean).join(", "), clip(summary)].filter(Boolean).join(" - ");

/** @returns {string} summary text, "" when the CV has nothing usable */
export const buildCvTrackSummary = (cv) =>
  [
    (cv?.skills || []).map((skill) => clip(skill.name)).filter(Boolean).join(", "),
    ...(cv?.experiences || []).map((item) => line(item.role, item.tech, item.summary)),
    ...(cv?.projects || []).map((item) => line(item.name, item.tech, item.summary)),
  ]
    .filter(Boolean)
    .join("\n");
