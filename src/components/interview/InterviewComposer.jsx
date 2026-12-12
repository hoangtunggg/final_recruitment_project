import { FiRotateCcw, FiVolume2 } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import InterviewRecorderButton from "./InterviewRecorderButton";
import InterviewStatusLine from "./InterviewStatusLine";
import { formatClock } from "./interview-format";

// The one line under the mic. Priority: recording (auto-send countdown / "take your time") > transcribing > a message set by the flow (no speech, mic or
// connection lost ...) > the AI / send status (thinking, could not send) > the question is being read > "press the mic".
const recorderLine = ({ recorderState, recStatus, voice, turns, autoTurn }) => {
  if (recorderState === "recording") {
    if (autoTurn.autoStopIn) return { key: "rec.autoStop", values: { n: autoTurn.autoStopIn } };
    if (autoTurn.needsTime) return { key: "rec.takeYourTime" };
    return { key: "rec.recording", values: { time: formatClock(voice.recordingSeconds) } };
  }
  if (recorderState === "busy") return { key: "rec.transcribing" };
  if (recStatus) return recStatus;
  if (turns.chatStatus) return turns.chatStatus;
  if (turns.busy) return { key: "chat.listening" };
  if (voice.speakState === "loading" || voice.speakState === "playing") return { key: "rec.reading" };
  if (voice.speakState === "failed" || voice.speakState === "unavailable") return { key: "rec.speakFailed", tone: "warn" };
  return { key: "rec.pressMic" };
};

/** Answer area of a voice-only interview: big mic, one status line, "listen again", and "send again" after a failed send. */
const InterviewComposer = ({ session }) => {
  const { t } = useTranslation("interview");
  const { turns, voice, controls, recorderState } = session;
  const status = recorderLine(session);

  return (
    <div className="flex flex-col items-center rounded-card border border-tint-line bg-surface px-5 pb-5 pt-4" data-testid="interview-composer">
      <InterviewRecorderButton
        state={recorderState}
        level={voice.micLevel}
        aiSpeaking={voice.speakState === "loading" || voice.speakState === "playing"}
        disabled={controls.micDisabled}
        onClick={session.toggleRecording}
      />
      <InterviewStatusLine status={status} center className="text-base" testId="interview-rec-status" />
      <div className="mt-3 flex flex-wrap justify-center gap-3">
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<FiVolume2 aria-hidden="true" />}
          data-testid="interview-replay"
          disabled={controls.sideDisabled}
          onClick={turns.replayQuestion}
        >
          {t("question.replay")}
        </Button>
        {turns.showRetry && (
          <Button
            variant="outline"
            size="sm"
            leftIcon={<FiRotateCcw aria-hidden="true" />}
            data-testid="interview-retry"
            onClick={turns.runNextTurn}
          >
            {t("question.retry")}
          </Button>
        )}
      </div>
    </div>
  );
};

export default InterviewComposer;
