import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import { noticeParts } from "../../utils/resume-studio/apply-notice-model";

/** Outcome of the last apply (applied / stale / failed), the undo button and the "review again" shortcut after a stale error. */
const ApplyNotice = ({ notice, message, canUndo, canReviewAgain, reviewing, staleAction = "review", onUndo, onReviewAgain }) => {
  const { t } = useTranslation("cvStudio");
  const ref = useRef(null);
  // The apply button that was clicked is disabled now: keyboard focus moves here so it is not lost to <body>.
  useEffect(() => {
    if (notice || message) ref.current?.focus();
  }, [notice, message]);
  const parts = noticeParts({ notice, message, canUndo, staleAction, canReviewAgain });
  if (!parts.show) return null;
  const tone = notice?.type === "applied" || !notice ? "border-line bg-tint text-ink" : "border-warning/40 bg-warning/10 text-ink";
  return (
    <div ref={ref} tabIndex={-1} data-focus-fallback="" role={notice?.type === "applied" || !notice ? "status" : "alert"} className={`space-y-2 rounded-card focus:outline-none focus-visible:shadow-focus border p-3 text-sm ${tone}`} data-testid="apply-notice" data-type={notice?.type ?? ""}>
      {parts.textKey && <p>{t(parts.textKey)}</p>}
      {message && <p>{message}</p>}
      <div className="flex flex-wrap gap-2">
        {parts.reviewAgain && (
          <Button size="sm" onClick={onReviewAgain} disabled={!canReviewAgain} loading={reviewing} data-testid="review-again">
            {t(parts.reviewKey)}
          </Button>
        )}
        {parts.onlySavedHint && <span className="self-center text-xs text-muted">{t("review.onlySaved")}</span>}
        {parts.undo && (
          <Button size="sm" variant="outline" onClick={onUndo} data-testid="undo-button">
            {t("undo.button")}
          </Button>
        )}
      </div>
    </div>
  );
};

export default ApplyNotice;
