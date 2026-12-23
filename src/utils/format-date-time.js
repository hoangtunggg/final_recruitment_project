/** "11/12/2026 14:05" (24-hour clock) in the locale's date order. */
export function formatDateTime(value, locale) {
  return `${new Date(value).toLocaleDateString(locale)} ${formatTimeOfDay(value, locale)}`;
}

/** True when the value falls on the calendar day before `now` (not merely 24 to 48 hours ago). */
export function isYesterday(value, now = new Date()) {
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return new Date(value).toDateString() === yesterday.toDateString();
}

/** "14:05" */
export function formatTimeOfDay(value, locale) {
  return new Date(value).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
