// Option values sent to the API (never translated); labels come from common:enums or employer:jobEditor.
export const JOB_TYPES = ["Full-time", "Part-time", "Contract", "Internship", "Temporary"];

export const EXPERIENCE_LEVELS = ["Entry Level", "Mid Level", "Senior Level", "Lead", "Manager"];

// "Published" is an older name of "active" (both are open to candidates), so the form offers only "active".
export const STATUS_OPTIONS = ["active", "Draft", "Closed"];

// Hint shown under each status card, keyed by status value -> employer:jobEditor.statusHint.<key>
export const STATUS_HINT_KEY = {
  active: "live",
  Draft: "internal",
  Closed: "archived",
};
