// /interview: AI mock interview, ported from the AI repo's dev interview page (look and behaviour).
// Steps: setup -> permission (device check) -> question (voice only) -> result (report). The site Navbar stays on top
// like on every other page; while the interview runs, leaving through a link asks first (useInterviewLeaveGuard).
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import InterviewConfirmDialog from "../../components/interview/InterviewConfirmDialog";
import InterviewPermissionScreen from "../../components/interview/InterviewPermissionScreen";
import InterviewQuestionScreen from "../../components/interview/InterviewQuestionScreen";
import InterviewResultScreen from "../../components/interview/InterviewResultScreen";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import InterviewSetupScreen from "../../components/interview/InterviewSetupScreen";
import useInterviewLeaveGuard from "../../hooks/useInterviewLeaveGuard";
import useInterviewSession from "../../hooks/useInterviewSession";
import useInterviewSetup from "../../hooks/useInterviewSetup";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";

/** One interview visit. Remounted (key) for "New interview", which resets every hook and releases the devices. */
const InterviewRun = ({ onRestart }) => {
  const { t } = useTranslation("interview");
  const [searchParams] = useSearchParams();
  const handleUnauthorized = useInterviewUnauthorizedRedirect(); // expired / revoked login: log in again, come back

  // Browser tab title in the active language.
  const documentTitle = t("page.documentTitle");
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  const session = useInterviewSession({ onUnauthorized: handleUnauthorized });
  const setup = useInterviewSetup({
    jobId: searchParams.get("jobId"),
    active: session.screen === "setup",
    onReady: session.begin,
    onUnauthorized: handleUnauthorized,
  });

  const { screen } = session;
  useInterviewLeaveGuard(screen === "question", session.confirm.ask);
  return (
    <div className="min-h-screen bg-canvas" data-testid="interview-page" data-screen={screen}>
      <div className="relative mx-auto max-w-[900px] px-5 pb-24 pt-8 sm:pt-12">
        {screen === "setup" && <InterviewSetupScreen setup={setup} startError={session.startError} />}
        {screen === "permission" && (
          <InterviewPermissionScreen
            voice={session.voice}
            status={session.permissionStatus}
            onEnableMic={session.enableMic}
            onBack={session.backToSetup}
            onStart={session.startInterview}
          />
        )}
        {screen === "question" && <InterviewQuestionScreen session={session} />}
        {screen === "result" && (
          <InterviewResultScreen result={session.result} onRetry={session.retryResult} onRestart={onRestart} />
        )}
      </div>
      <InterviewConfirmDialog request={session.confirm.request} onSettle={session.confirm.settle} />
    </div>
  );
};

/** Candidates and admins only (InterviewRoleGate); a friendly page for everyone else. */
const InterviewPage = () => {
  const [runId, setRunId] = useState(0);
  return (
    <InterviewRoleGate>
      <InterviewRun key={runId} onRestart={() => setRunId((id) => id + 1)} />
    </InterviewRoleGate>
  );
};

export default InterviewPage;
