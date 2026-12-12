import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { useLocale } from "../../../i18n/helpers";
import { Badge, Card } from "../../ui";
import { VERDICT_TONES } from "../interview-score-bands";
import { durationMinutes, formatDateTime } from "../interview-format";

/**
 * One past interview in the list. A finished one (it has a saved report) links to its detail page; one that was
 * left unfinished is a plain card with the "not finished" chip (there is no report to open, and no resume).
 */
const InterviewHistoryRow = ({ item }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const num = useInterviewNumber();
  const locale = useLocale();
  const minutes = durationMinutes(item.duration_s);
  const finished = item.has_report;

  const details = [
    formatDateTime(item.started_at, locale),
    label("levels", item.level),
    minutes !== null && t("history.minutes", { minutes }),
  ].filter(Boolean);

  const body = (
    <>
      <div className="min-w-0">
        <p className="font-bold">{label("tracks", item.track) || t("history.unknownTrack")}</p>
        {item.job_title && (
          <p className="truncate text-sm text-muted" data-testid="interview-history-job">
            {t("history.forJob", { title: item.job_title })}
          </p>
        )}
        <p className="mt-1 text-sm text-muted">{details.join(" · ")}</p>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {finished ? (
          <>
            {item.verdict && <Badge tone={VERDICT_TONES[item.verdict] || "primary"}>{label("report.verdict", item.verdict)}</Badge>}
            <span
              className="whitespace-nowrap text-2xl font-extrabold text-primary-text"
              data-testid="interview-history-score"
            >
              {num(item.score)}
              <small className="text-sm font-medium text-muted">/10</small>
            </span>
          </>
        ) : (
          <Badge tone="warning" data-testid="interview-history-unfinished">
            {t("history.unfinished")}
          </Badge>
        )}
      </div>
    </>
  );

  const layout = "flex flex-wrap items-center justify-between gap-x-6 gap-y-3";
  return finished ? (
    <Card
      as={Link}
      to={`/interview/history/${encodeURIComponent(item.session_id)}`}
      interactive
      tone="tint"
      className={layout}
      data-testid="interview-history-row"
    >
      {body}
    </Card>
  ) : (
    <Card tone="grey" className={layout} data-testid="interview-history-row">
      {body}
    </Card>
  );
};

export default InterviewHistoryRow;
