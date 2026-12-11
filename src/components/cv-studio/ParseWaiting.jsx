import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { waitingState } from "../../utils/resume-studio/parse-waiting";

/**
 * Shown while a CV is being read. Real elapsed seconds only (the server reports nothing finer, so nothing is invented).
 * The OCR line appears at once for an image and after 10 s for any other file.
 */
const ParseWaiting = ({ isImage }) => {
  const { t } = useTranslation("cvStudio");
  const [elapsedMs, setElapsedMs] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setElapsedMs(Date.now() - started), 1000);
    return () => clearInterval(timer);
  }, []);
  const { showOcr, seconds } = waitingState({ isImage, elapsedMs });
  return (
    <div role="status" aria-live="polite" className="flex items-start gap-3 text-sm text-ink" data-testid="parse-waiting">
      <span aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-primary-600 border-t-transparent" />
      <div>
        <p className="font-medium">{t("source.parsing")}</p>
        {showOcr && <p className="text-muted">{t("source.waitingOcr")}</p>}
        {showOcr && <p className="text-muted">{t("source.waitedSeconds", { seconds })}</p>}
      </div>
    </div>
  );
};

export default ParseWaiting;
