// /interview: AI mock interview, ported from the AI repo's dev interview page (look and behaviour).
// Steps: setup -> permission (device check) -> preparing (wait + countdown) -> question (voice only) -> result (report). The site Navbar stays on top
// like on every other page; while the interview runs, leaving through a link asks first (useInterviewLeaveGuard).
import { useCallback, useEffect, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFeatureFlags } from "../../components/cv-studio/cv-studio-flag";
import InterviewConfirmDialog from "../../components/interview/InterviewConfirmDialog";
import InterviewHandoffStartLine from "../../components/interview/InterviewHandoffStartLine";
import InterviewPermissionScreen from "../../components/interview/InterviewPermissionScreen";
import InterviewPreparingScreen from "../../components/interview/InterviewPreparingScreen";
import InterviewQuestionScreen from "../../components/interview/InterviewQuestionScreen";
import InterviewResultScreen from "../../components/interview/InterviewResultScreen";
import InterviewRoleGate from "../../components/interview/InterviewRoleGate";
import InterviewSetupScreen from "../../components/interview/InterviewSetupScreen";
import { readPreset } from "../../components/interview/interview-start-preset";
import useInterviewHandoff from "../../hooks/useInterviewHandoff";
import useInterviewLeaveGuard from "../../hooks/useInterviewLeaveGuard";
import useInterviewSession from "../../hooks/useInterviewSession";
import useInterviewSetup from "../../hooks/useInterviewSetup";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { parseHandoffParams } from "../../utils/interview-handoff/handoff-setup";
import { handoffReviewIdFor } from "../../utils/interview-handoff/handoff-wiring";

/** One interview visit. Remounted (key) for "New interview", which resets every hook and releases the devices. */
const InterviewRun = ({ onRestart }) => {
  const { t } = useTranslation("interview");
  const [searchParams, setSearchParams] = useSearchParams();
  const { state: linkState } = useLocation();
  const { INTERVIEW_HANDOFF_ENABLED } = useFeatureFlags();
  const handleUnauthorized = useInterviewUnauthorizedRedirect(); // expired / revoked login: log in again, come back

  // Browser tab title in the active language.
  const documentTitle = t("page.documentTitle");
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  const session = useInterviewSession({ onUnauthorized: handleUnauthorized });
  // `?reviewId=` (CV Studio handoff): only with the build flag; "do not use the review" drops it from the URL (no history entry).
  const reviewId = handoffReviewIdFor({ flag: INTERVIEW_HANDOFF_ENABLED, reviewId: parseHandoffParams(searchParams).reviewId });
  const removeParam = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete("reviewId");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);
  const handoff = useInterviewHandoff({ reviewId, removeParam });
  const setup = useInterviewSetup({
    handoff,
    jobId: searchParams.get("jobId"),
    active: session.screen === "setup",
    onReady: session.begin,
    onUnauthorized: handleUnauthorized,
    preset: readPreset(linkState), // "practise again" of a past interview
  });

  const { screen } = session;
  const leaveText = screen === "preparing" ? "leave.textPreparing" : "leave.text";
  useInterviewLeaveGuard(screen === "preparing" || screen === "question", session.confirm.ask, leaveText);
  return (
    <div className="flex-1 bg-canvas" data-testid="interview-page" data-screen={screen}>
      <div className="relative mx-auto max-w-[900px] px-5 pb-24 pt-8 sm:pt-12">
        {screen === "setup" && <InterviewSetupScreen setup={setup} startError={session.startError} handoff={handoff} />}
        {screen === "permission" && (
          <InterviewPermissionScreen
            voice={session.voice}
            status={session.permissionStatus}
            onEnableMic={session.enableMic}
            onBack={session.backToSetup}
            onStart={session.startInterview}
          />
        )}
        {screen === "preparing" && (
          <InterviewPreparingScreen secondsLeft={session.getReady.secondsLeft} onStartNow={session.getReady.skip} />
        )}
        {screen === "question" && (
          <>
            <InterviewHandoffStartLine notice={session.handoffNotice} />
            <InterviewQuestionScreen session={session} />
          </>
        )}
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
