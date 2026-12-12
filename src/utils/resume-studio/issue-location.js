// Where in the CV a review issue points: used by the issue card to say "Kinh nghiệm 2 › Gạch đầu dòng 3" and to jump there.
import { ENTRY_LIST } from "./editor-model.js";

/** The issue's target ({section, item_id, bullet_id, field}) or, failing that, its suggestion's; null when it has none. */
export function issueTarget(issue) {
  const target = issue?.target ?? issue?.suggestion?.target ?? null;
  return target && typeof target.section === "string" ? target : null;
}

/**
 * 1-based positions of the target inside `resume`: {section, itemIndex, bulletIndex, itemId, bulletId}.
 * itemIndex / bulletIndex are null when the target names no item / bullet or it is no longer in the CV (edited since).
 */
export function issueLocation(target, resume) {
  if (!target) return null;
  const { section } = target;
  const itemId = target.item_id ?? null;
  const bulletId = target.bullet_id ?? null;
  const items = Array.isArray(resume?.[section]) ? resume[section] : [];
  const i = itemId ? items.findIndex((item) => item?.id === itemId) : -1;
  const entries = i >= 0 && ENTRY_LIST[section] ? items[i][ENTRY_LIST[section]] ?? [] : [];
  const b = bulletId ? entries.findIndex((entry) => entry?.id === bulletId) : -1;
  return {
    section,
    itemId: i >= 0 ? itemId : null,
    bulletId: b >= 0 ? bulletId : null,
    itemIndex: i >= 0 ? i + 1 : null,
    bulletIndex: b >= 0 ? b + 1 : null,
  };
}
