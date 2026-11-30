// Small pure formatting helpers shared by the interview screens.

/** 125 -> "02:05" (countdown, recording time). */
export const formatClock = (totalSeconds) => {
  const seconds = Math.max(0, Math.round(totalSeconds));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
};

/** Number for display ("7,5" in vi-VN); "–" when the API did not provide a value. */
export const formatNumber = (value, locale, maxFractionDigits = 1) =>
  value == null ? "–" : Number(value).toLocaleString(locale, { maximumFractionDigits: maxFractionDigits });

/** "29 thg 11, 2026, 17:30" (vi-VN) / "Nov 29, 2026, 5:30 PM" (en-US); "" when the date is missing or invalid. */
export const formatDateTime = (value, locale) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" })
    : "";
};

/** Whole minutes (at least 1) of a duration in seconds; null when unknown. */
export const durationMinutes = (seconds) => (Number.isFinite(seconds) ? Math.max(1, Math.round(seconds / 60)) : null);

/** Up to two initials of a person's name for the avatar ("Nguyễn Văn A" -> "NA"). */
export const initialsOf = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const letters = parts.length === 1 ? [parts[0]] : [parts[0], parts[parts.length - 1]];
  return letters.map((part) => part[0]).join("").toUpperCase();
};

/** Links in AI-written study plans: only http(s) is clickable (blocks "javascript:" and friends). */
export const safeHttpUrl = (url) => {
  try {
    return ["http:", "https:"].includes(new URL(url).protocol) ? url : "";
  } catch {
    return "";
  }
};

/** Whole seconds since the interview started. */
export const elapsedSeconds = (startedAt) => Math.round((Date.now() - startedAt) / 1000);

/** Title of a topic id inside the interview plan ({phases: [{topics: [{id, title}]}]}). "" when unknown. */
export const findTopicTitle = (topicId, plan) => {
  for (const phase of plan?.phases || []) {
    for (const topic of phase.topics || []) if (topic.id === topicId) return topic.title;
  }
  return "";
};
