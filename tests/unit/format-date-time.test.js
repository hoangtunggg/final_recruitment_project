import assert from "node:assert/strict";
import test from "node:test";
import { formatDateTime, formatTimeOfDay, isYesterday } from "../../src/utils/format-date-time.js";

test("date and time use the locale's date order and a 24-hour hh:mm clock", () => {
  const evening = new Date(2026, 11, 11, 19, 5, 42);
  assert.equal(formatDateTime(evening, "vi-VN"), "11/12/2026 19:05");
  assert.equal(formatDateTime(evening, "en-US"), "12/11/2026 19:05");
  assert.equal(formatTimeOfDay(new Date(2026, 11, 11, 0, 7), "en-US"), "00:07");
});

test("yesterday means the previous calendar day, not 24 to 48 hours ago", () => {
  const now = new Date(2026, 11, 23, 15, 0);
  assert.equal(isYesterday(new Date(2026, 11, 22, 0, 1), now), true);
  assert.equal(isYesterday(new Date(2026, 11, 21, 23, 0), now), false); // 40 hours ago
  assert.equal(isYesterday(new Date(2026, 11, 31, 9, 0), new Date(2027, 0, 1, 8, 0)), true);
});
