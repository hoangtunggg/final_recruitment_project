import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewStatusText from "../../hooks/useInterviewStatusText";
import { Button, Card } from "../ui";
import InterviewReport from "./report/InterviewReport";
import ReportVoiceSummary from "./report/ReportVoiceSummary";

// One line telling where the report is: loading / nothing to report / failed / done.
const resultStatus = (result) => {
  switch (result.phase) {
    case "empty":
      return { key: "result.empty" };
    case "error":
      return result.error;
    case "done":
      return { key: "result.done", values: { minutes: result.minutes, answers: result.turns.length } };
    default:
      return { key: "result.loading" };
  }
};

/**
 * Step 4: a short "done" card (status line + next steps), then the report and the speaking-delivery summary.
 * `result` = useInterviewResult().result, onRetry = fetch the report again, onRestart = start a new interview.
 */
const InterviewResultScreen = ({ result, onRetry, onRestart }) => {
  const { t } = useTranslation("interview");
  const statusText = useInterviewStatusText(resultStatus(result));
  const failed = result.phase === "error";

  return (
    <section aria-label={t("result.region")} data-testid="interview-result">
      <Card tone="tint" padding="lg" className="w-full px-6 py-8 text-center sm:px-10">
        <h1 className="text-3xl font-extrabold leading-10">{t("result.title")}</h1>
        <p
          role="status"
          data-testid="interview-result-status"
          className={`mt-3 text-lg leading-7 ${failed ? "text-danger" : "text-muted"}`}
        >
          {statusText}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {failed && (
            <Button variant="outline" data-testid="interview-result-retry" onClick={onRetry}>
              {t("result.retry")}
            </Button>
          )}
          <Button variant="outline" as={Link} to="/interview/history" data-testid="interview-result-history">
            {t("history.link")}
          </Button>
          <Button variant="outline" as={Link} to="/interview/roadmap" data-testid="interview-result-roadmap">
            {t("roadmap.link")}
          </Button>
          <Button data-testid="interview-restart" onClick={onRestart}>
            {t("result.restart")}
          </Button>
        </div>
      </Card>
      {result.phase === "done" && <InterviewReport report={result.report} turns={result.turns} />}
      {result.summary && <ReportVoiceSummary summary={result.summary} />}
    </section>
  );
};

export default InterviewResultScreen;
