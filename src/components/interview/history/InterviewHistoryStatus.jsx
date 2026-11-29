import { useTranslation } from "react-i18next";
import { Button, EmptyState, Spinner } from "../../ui";

/**
 * Loading and failure states of the history screens. `state` = useInterviewHistoryLoader().state.
 * Renders nothing once the data is ready, so a page can show this first and its content after.
 */
const InterviewHistoryStatus = ({ state, onRetry, backAction }) => {
  const { t } = useTranslation("interview");

  if (state.phase === "loading") {
    return (
      <div className="flex justify-center py-16 text-primary-text" data-testid="interview-history-loading">
        <Spinner size="lg" label={t("history.loading")} />
      </div>
    );
  }
  if (state.phase === "error") {
    return (
      <EmptyState
        title={t(state.notFound ? "history.notFound" : "history.loadFailed")}
        action={
          state.notFound ? (
            backAction
          ) : (
            <Button variant="outline" onClick={onRetry} data-testid="interview-history-retry">
              {t("history.retry")}
            </Button>
          )
        }
      />
    );
  }
  return null;
};

export default InterviewHistoryStatus;
