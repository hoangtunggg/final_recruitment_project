// /interview/history: the signed-in user's past interviews, newest first. Finished ones open their report;
// unfinished ones are only listed ("not finished": no report, no resume).
import { FiClock } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import InterviewHistoryLayout from "../../components/interview/history/InterviewHistoryLayout";
import InterviewHistoryRow from "../../components/interview/history/InterviewHistoryRow";
import InterviewHistoryStatus from "../../components/interview/history/InterviewHistoryStatus";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import { Button, EmptyState, PageHeader } from "../../components/ui";
import useInterviewHistoryLoader from "../../hooks/useInterviewHistoryLoader";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { fetchHistory } from "../../services/interviewService";

const HistoryList = () => {
  const { t } = useTranslation("interview");
  const handleUnauthorized = useInterviewUnauthorizedRedirect();
  const { state, reload } = useInterviewHistoryLoader(fetchHistory, handleUnauthorized);
  const items = state.phase === "ready" ? state.data : [];

  return (
    <InterviewHistoryLayout testId="interview-history">
      <PageHeader
        align="center"
        title={t("history.title")}
        subtitle={t("history.lead")}
        actions={
          <div className="flex flex-wrap justify-center gap-2">
            <Button as={Link} to="/interview/roadmap" variant="outline" size="sm" data-testid="interview-history-roadmap">
              {t("roadmap.link")}
            </Button>
            <Button as={Link} to="/interview" variant="outline" size="sm" data-testid="interview-history-new">
              {t("history.newInterview")}
            </Button>
          </div>
        }
        className="mb-10 sm:mb-14"
      />
      <InterviewHistoryStatus state={state} onRetry={reload} />
      {state.phase === "ready" &&
        (items.length === 0 ? (
          <EmptyState
            icon={<FiClock />}
            title={t("history.empty.title")}
            description={t("history.empty.text")}
            action={
              <Button as={Link} to="/interview">
                {t("history.empty.action")}
              </Button>
            }
          />
        ) : (
          <ul className="mx-auto flex max-w-3xl flex-col gap-4" data-testid="interview-history-list">
            {items.map((item) => (
              <li key={item.session_id}>
                <InterviewHistoryRow item={item} />
              </li>
            ))}
          </ul>
        ))}
    </InterviewHistoryLayout>
  );
};

/** Candidates and admins only (the interview API rejects other roles). */
const InterviewHistoryPage = () => (
  <InterviewRoleGate>
    <HistoryList />
  </InterviewRoleGate>
);

export default InterviewHistoryPage;
