import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import { startElapsedTimer, waitingState } from "../../utils/resume-studio/parse-waiting";

/**
 * Shown while a CV is being read. Real elapsed seconds only (the server reports nothing finer, so nothing is invented).
 * The OCR line appears at once for an image and after 10 s for any other file. The live region announces state changes
 * only; the seconds counter sits outside it so a screen reader is not read a new number every second.
 */
const ParseWaiting = ({ isImage, onCancel }) => {
  const { t } = useTranslation("cvStudio");
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    return startElapsedTimer(setElapsedMs);
  }, []);
  const { showOcr, seconds } = waitingState({ isImage, elapsedMs });
  return (
    <div className="flex flex-wrap items-start gap-3 text-sm text-ink" data-testid="parse-waiting">
      <span aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
      <div>
        <div role="status" aria-live="polite">
          <p className="font-medium">{t("source.parsing")}</p>
          {showOcr && <p className="text-muted">{t("source.waitingOcr")}</p>}
        </div>
        {showOcr && (
          <p className="text-muted" data-testid="parse-seconds">
            {t("source.waitedSeconds", { seconds })}
          </p>
        )}
      </div>
      {onCancel && (
        <Button size="sm" variant="outline" onClick={onCancel} data-testid="parse-cancel">
          {t("source.cancel")}
        </Button>
      )}
    </div>
  );
};

export default ParseWaiting;
