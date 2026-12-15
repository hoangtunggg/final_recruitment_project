// Application statuses as shown on screen (spec 021 US7): the list the admin configured (GET /api/settings/ui -> status_options)
// merged over the built-in list in application-status-options.js. Pure: no React, no i18n, so a unit test can run it directly.
import { APPLICATION_STATUSES } from "./application-status-options.js";

// Set when an application is submitted / withdrawn: the server never lets the admin hide them, and neither does the screen.
const ALWAYS_VISIBLE = ["pending", "withdrawn"];

/**
 * @param config the `status_options` array from the API, or anything else (null, undefined, junk) when the call failed
 * @param language "vi" | "en": which of label_vi / label_en to use
 * @param fallbackLabel (code) => the built-in (i18n) label, used for a code the API did not send or sent with an empty label
 * @returns all 9 statuses as [{ code, label, visible }] in display order. Unknown codes in `config` are dropped; a code missing from
 *          it is appended after the configured ones, visible, in its built-in position. A failed call = the built-in list as before.
 */
export function mergeStatusOptions(config, language, fallbackLabel) {
  const field = language === "en" ? "label_en" : "label_vi";
  const configured = new Map();
  if (Array.isArray(config)) {
    for (const item of config) {
      if (item && APPLICATION_STATUSES.includes(item.code) && !configured.has(item.code)) configured.set(item.code, item);
    }
  }
  return APPLICATION_STATUSES.map((code, index) => {
    const item = configured.get(code);
    const label = typeof item?.[field] === "string" ? item[field].trim() : "";
    const position = Number.isFinite(item?.order) ? item.order : APPLICATION_STATUSES.length + index + 1;
    return { position, status: { code, label: label || fallbackLabel(code), visible: ALWAYS_VISIBLE.includes(code) || item?.visible !== false } };
  })
    .sort((a, b) => a.position - b.position) // stable: equal positions keep the built-in order
    .map((entry) => entry.status);
}

/**
 * What to offer when changing the status of an application that is now at `current`: every visible status, plus `current` itself if it is
 * hidden (so the dialog still shows where the application is). A hidden status only disappears as a NEW choice, never from a list or a badge.
 */
export const statusChoices = (statuses, current) => statuses.filter((status) => status.visible || status.code === current);
