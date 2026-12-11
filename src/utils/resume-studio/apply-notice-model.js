// What the apply notice says and offers, and the pending suggestion of the apply flow. Pure (no React).
import { isStaleCode } from "./apply-flow.js";

const MESSAGE = { applied: "apply.appliedHint", stale: "apply.stale", error: "apply.failed" };

export const appliedNotice = (origin) => ({ type: "applied", origin });

/** {type: "stale"|"error", code, origin}: the origin tells the notice which next step to offer. */
export function failedNotice(error, origin) {
  const code = error?.code ?? "invalid_result";
  return { type: isStaleCode(code) ? "stale" : "error", code, origin };
}

/** Parts of the apply notice. `staleAction` = "review" | "section" (see staleActionOf). */
export function noticeParts({ notice, message, canUndo, staleAction = "review", canReviewAgain = false }) {
  const stale = notice?.type === "stale";
  return {
    show: Boolean(notice || canUndo || message),
    textKey: notice ? MESSAGE[notice.type] : null,
    reviewAgain: stale,
    reviewKey: staleAction === "section" ? "sectionReview.again" : "apply.reviewAgain",
    onlySavedHint: stale && !canReviewAgain,
    undo: Boolean(canUndo),
  };
}

/** What the stale notice offers: "review" (whole CV) | "section". */
export const staleActionOf = (origin) => (origin?.kind === "section" ? "section" : "review");

/** What waits for the dialog: the suggestion and where it came from. */
export const pendingOf = (state) => ({ suggestion: state?.suggestion ?? null, origin: state?.origin ?? null });
