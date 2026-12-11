// What the apply notice says and offers, and the pending suggestion of the apply flow. Pure (no React).
import { isStaleCode } from "./apply-flow.js";

const MESSAGE = { applied: "apply.appliedHint", stale: "apply.stale", error: "apply.failed" };

export const appliedNotice = (origin) => ({ type: "applied", origin });

/** {type: "stale"|"error", code, origin}: the origin tells the notice which next step to offer. */
export function failedNotice(error, origin) {
  const code = error?.code ?? "invalid_result";
  return { type: isStaleCode(code) ? "stale" : "error", code, origin };
}

/** Parts of the apply notice. `staleAction` = "review" | "section" | "regenerate" (see staleActionOf). */
export function noticeParts({ notice, message, canUndo, staleAction = "review", canReviewAgain = false }) {
  const stale = notice?.type === "stale";
  const retryable = stale && staleAction !== "regenerate";
  return {
    show: Boolean(notice || canUndo || message),
    textKey: notice ? (stale && staleAction === "regenerate" ? "apply.staleGenerated" : MESSAGE[notice.type]) : null,
    reviewAgain: retryable,
    reviewKey: staleAction === "section" ? "sectionReview.again" : "apply.reviewAgain",
    onlySavedHint: retryable && !canReviewAgain,
    undo: Boolean(canUndo),
  };
}

export const pendingOf = (state) => ({ suggestion: state?.suggestion ?? null, sources: state?.sources ?? [], tokens: state?.tokens ?? [], planner: state?.planner ?? null, origin: state?.origin ?? null });
