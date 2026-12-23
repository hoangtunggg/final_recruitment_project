// /interview/history/:sessionId: one past interview, with the same report as the result screen and the
// candidate's own answers (saved when the interview was finished).
import { useCallback } from "react";
import { FiArrowLeft, FiPlay } from "react-icons/fi";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import InterviewHistoryLayout from "../../components/interview/history/InterviewHistoryLayout";
import InterviewHistoryStatus from "../../components/interview/history/InterviewHistoryStatus";
import { durationMinutes, formatDateTime } from "../../components/interview/interview-format";
import { practiceAgainLink } from "../../components/interview/interview-start-preset";
import InterviewReport from "../../components/interview/report/InterviewReport";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewLabel from "../../hooks/useInterviewLabel";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { useLocale } from "../../i18n/helpers";
import { fetchHistoryItem } from "../../services/interviewService";

/** The report components read the answers like the result screen keeps them: {turn_number, answer, evaluation}. */
const toReportTurns = (answers) =>
  (answers || []).map((item) => ({
    turn_number: item.turn_number,
    answer: item.answer,
    evaluation: { turn_score_10: item.turn_score },
  }));

const BackToHistory = () => {
  const { t } = useTranslation("interview");
  return (
    <Button as={Link} to="/interview/history" variant="outline" size="sm" leftIcon={<FiArrowLeft aria-hidden="true" />}>
      {t("history.back")}
    </Button>
  );
};

const PracticeAgain = ({ item }) => {
  const { t } = useTranslation("interview");
  return (
    <Button as={Link} {...practiceAgainLink(item)} size="sm" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-practice-again">
      {t("history.practiceAgain")}
    </Button>
  );
};

const HistoryDetail = () => {
  const { t } = useTranslation("interview");
  const { sessionId } = useParams();
  const label = useInterviewLabel();
  const locale = useLocale();
  const handleUnauthorized = useInterviewUnauthorizedRedirect();
  const load = useCallback((signal) => fetchHistoryItem(sessionId, signal), [sessionId]);
  const { state, reload } = useInterviewHistoryLoader(load, handleUnauthorized);
  const item = state.phase === "ready" ? state.data : null;
  const minutes = durationMinutes(item?.duration_s);

  const meta = item
    ? [
        formatDateTime(item.started_at, locale),
        label("tracks", item.track),
        label("levels", item.level),
        item.job_title && t("history.forJob", { title: item.job_title }),
        minutes !== null && t("history.minutes", { minutes }),
      ].filter(Boolean)
    : [];

  return (
    <InterviewHistoryLayout testId="interview-history-detail">
      <PageHeader
        title={t("history.detailTitle")}
        subtitle={meta.length ? meta.join(" · ") : undefined}
        actions={
          <>
            <BackToHistory />
            {item && <PracticeAgain item={item} />}
          </>
        }
        className="mb-6 sm:mb-8"
      />
      <InterviewHistoryStatus state={state} onRetry={reload} backAction={<BackToHistory />} />
      {item &&
        (item.report ? (
          <InterviewReport report={item.report} turns={toReportTurns(item.answers)} />
        ) : (
          <EmptyState title={t("history.noReport")} action={<BackToHistory />} />
        ))}
    </InterviewHistoryLayout>
  );
};

/** Candidates and admins only (the interview API rejects other roles). */
const InterviewHistoryDetailPage = () => (
  <InterviewRoleGate>
    <HistoryDetail />
  </InterviewRoleGate>
);

export default InterviewHistoryDetailPage;
