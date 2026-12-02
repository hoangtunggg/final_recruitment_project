import { FiClock } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Button, cx } from "../ui";
import { formatClock } from "./interview-format";

const LOW_TIME_S = 120;

/**
 * Status row of a running interview, under the site Navbar: which part and topic the candidate is in, one segment
 * per topic, the time left and "End and see results". progress = { index, total } (null before the plan arrives).
 */
const InterviewSessionBar = ({ progress, phase, topic, remainingSeconds, onEnd }) => {
  const { t, i18n } = useTranslation("interview");
  const total = progress?.total ?? 0;
  const index = progress?.index ?? 0;
  const phaseLabel = phase && i18n.exists(`interview:phase.${phase}`) ? t(`phase.${phase}`) : "";

  return (
    <div className="rounded-card border border-tint-line bg-surface px-5 py-4 sm:px-6" data-testid="interview-session-bar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-muted" data-testid="interview-progress-count">
            {[phaseLabel, total ? t("question.progress", { index, total }) : ""].filter(Boolean).join(" · ")}
          </p>
          {topic && <p className="truncate text-lg font-semibold">{topic}</p>}
        </div>
        <div className="flex items-center gap-3">
          {remainingSeconds !== null && (
            <span
              role="timer"
              title={t("header.timerTitle")}
              className={cx(
                "inline-flex items-center gap-2 rounded-pill border px-3 py-1.5 font-semibold tabular-nums",
                remainingSeconds <= LOW_TIME_S ? "border-brand-red bg-brand-red/5 text-danger" : "border-tint-line text-ink"
              )}
            >
              <FiClock aria-hidden="true" className="h-4 w-4" />
              <span data-testid="interview-timer">{formatClock(remainingSeconds)}</span>
            </span>
          )}
          <Button variant="outline" size="sm" data-testid="interview-end" onClick={onEnd}>
            {t("question.end")}
          </Button>
        </div>
      </div>
      {total > 0 && (
        <div
          role="progressbar"
          aria-label={t("question.progressLabel")}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={index}
          className="mt-3 flex gap-2"
        >
          {Array.from({ length: total }, (_, position) => (
            <span
              key={position}
              className={cx("h-1.5 flex-1 rounded-full", position < index ? "bg-primary-500" : "bg-primary-500/15")}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default InterviewSessionBar;
