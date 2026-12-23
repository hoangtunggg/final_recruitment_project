// One bullet has one suggestion: the button next to the bullet reuses what the suggestions column already shows.
import { issueSuggestion } from "./review-model.js";

const sameBullet = (a, b) => Boolean(a?.bullet_id) && a.section === b.section && a.item_id === b.item_id && a.bullet_id === b.bullet_id;

/**
 * The ready suggestion of the whole-CV review that changes the text of this bullet, or null (then the AI is asked).
 * Skipped: a review of another revision and a change already applied. A "have you used this skill?" suggestion comes
 * last: it adds a skill, so one about how the bullet is written goes first when the bullet has both.
 */
export function shownBulletSuggestion({ review, docFresh, target, isConflictDisabled }) {
  if (!docFresh) return null;
  const shown = (review?.result?.issues ?? [])
    .map(issueSuggestion)
    .filter((s) => s && s.op === "replace" && sameBullet(s.target, target) && !isConflictDisabled(s.conflict_key));
  return shown.find((s) => s.grounding !== "confirmed_skill") ?? shown[0] ?? null;
}

/** True when the suggestion asks the user to fill blanks added to an existing bullet. */
export const isBulletFill = (s) => Boolean(s?.op === "replace" && s.target?.bullet_id && s.placeholders?.length > 0);
