// Orchestrates one interview visit: setup -> permission -> preparing -> question (chat) -> result.
// The page's old global state `S` is `sRef` here; the device layer, turn loop, spoken answers and report each
// live in their own hook (useInterviewVoice / Turns / VoiceAnswer / Result) and are composed below.
import { useCallback, useRef, useState } from "react";
import { elapsedSeconds } from "../components/interview/interview-format";
import { buildStartBody, newSessionId } from "../components/interview/interview-start";
import { describeInterviewError, isUnauthorized } from "../services/interviewErrors";
import { startRequestOptions, withHandoff } from "../utils/interview-handoff/handoff-wiring";
import useHandoffStartNotice from "./useHandoffStartNotice";
import useInterviewAutoTurn from "./useInterviewAutoTurn";
import useInterviewChat from "./useInterviewChat";
import useInterviewClock from "./useInterviewClock";
import useInterviewConfirm from "./useInterviewConfirm";
import useInterviewCountdown from "./useInterviewCountdown";
import useInterviewResult from "./useInterviewResult";
import useInterviewTurns from "./useInterviewTurns";
import useInterviewVoice from "./useInterviewVoice";
import useInterviewVoiceAnswer from "./useInterviewVoiceAnswer";

const scrollToTop = () => window.scrollTo(0, 0);

export default function useInterviewSession({ onUnauthorized }) {
  const sRef = useRef(null); // the current session's data (plan, state, turns, pending turn ...)
  const [screen, setScreen] = useState("setup"); // setup | permission | preparing | question | result
  const [startError, setStartError] = useState(null);
  const [permissionStatus, setPermissionStatus] = useState(null);
  const [recStatus, setRecStatus] = useState(null);
  const [transcribing, setTranscribing] = useState(false);
  const [startedAt, setStartedAt] = useState(null);
  const [duration, setDuration] = useState(0); // minutes of the current session (for the countdown)

  const handoffNotice = useHandoffStartNotice();
  const chat = useInterviewChat();
  const voice = useInterviewVoice();
  const confirm = useInterviewConfirm();
  const { run: startCountdown, secondsLeft, skip } = useInterviewCountdown();
  const { result, run: runResult, retry: retryResult } = useInterviewResult();

  /** End of the session (by the candidate, or the plan is complete): free the devices, then build the report. */
  const finalizeSession = useCallback(
    (byCandidate) => {
      const S = sRef.current;
      S.ended = true; // late STT / next-turn results after this point are ignored
      voice.stopSpeaking();
      voice.abortRecording();
      voice.disableMic(); // turns the browser's recording indicator off
      S.durationS ??= elapsedSeconds(S.startedAt); // retrying the report keeps the duration at the moment it ended
      if (byCandidate && S.state) S.state.end_reason = "candidate_ended";
      setScreen("result");
      scrollToTop();
      runResult({
        sid: S.sid,
        state: S.state,
        turns: S.turns,
        voiceMetrics: S.voiceMetrics,
        durationS: S.durationS,
      });
    },
    [voice, runResult]
  );

  const turns = useInterviewTurns({
    sRef,
    chat,
    voice,
    confirm,
    finalizeSession,
    onUnauthorized,
    setRecStatus,
    setTranscribing,
  });
  const { toggleRecording } = useInterviewVoiceAnswer({
    sRef,
    chat,
    voice,
    submitTurn: turns.submitTurn,
    setChatStatus: turns.setChatStatus,
    setRecStatus,
    setTranscribing,
    onUnauthorized,
  });

  /** Setup finished (CV / JD parsed): remember the configuration and go ask for the microphone. */
  const begin = useCallback(
    (config) => {
      sRef.current = {
        ...config,
        sid: newSessionId(),
        turns: [],
        voiceMetrics: [],
        ended: false,
        pending: null,
      };
      setDuration(config.duration);
      setStartError(null);
      handoffNotice.reset();
      setPermissionStatus(null);
      setScreen("permission");
      scrollToTop();
      voice.checkService();
    },
    [voice, handoffNotice]
  );

  const backToSetup = useCallback(() => {
    setScreen("setup");
    scrollToTop();
  }, []);

  const enableMic = useCallback(async () => {
    if (voice.hasMic()) return;
    try {
      await voice.enableMic();
      setPermissionStatus(null);
    } catch {
      setPermissionStatus({ key: "permission.micDenied", tone: "warn" });
    }
  }, [voice]);

  /** Permission screen -> first question prepared off screen -> countdown -> interview; the clock starts only then. */
  const startInterview = useCallback(async () => {
    const S = sRef.current;
    setScreen("preparing");
    scrollToTop();
    chat.clear();
    turns.beginPreparing();
    try {
      const body = buildStartBody(S);
      const done = await turns.streamQuestion("start", body, startRequestOptions(body, handoffNotice.set));
      S.plan = done.plan;
      S.state = done.state;
      if (!(await startCountdown())) return; // the page was left
      S.startedAt = Date.now();
      setStartedAt(S.startedAt);
      setScreen("question");
      scrollToTop();
      turns.showQuestion(done);
    } catch (error) {
      if (S.ended) return;
      if (isUnauthorized(error)) return void onUnauthorized();
      setScreen("setup");
      scrollToTop();
      setStartError(withHandoff(describeInterviewError(error, "setup.startFailed"), error)); // incl. 429 quota and 502/504
    }
  }, [chat, turns, startCountdown, onUnauthorized, handoffNotice]);

  /** "End and see results" button, with a confirmation. */
  const endByButton = useCallback(async () => {
    const hasAnswers = sRef.current.turns.length > 0;
    const yes = await confirm.ask({
      titleKey: "end.title",
      textKey: hasAnswers ? "end.textWithAnswers" : "end.textNoAnswers",
      okKey: "end.ok",
      cancelKey: "end.cancel",
    });
    if (yes && !sRef.current.ended) finalizeSession(true);
  }, [confirm, finalizeSession]);

  const remainingSeconds = useInterviewClock({
    running: screen === "question",
    startedAt,
    durationMinutes: duration,
  });

  const recorderState = voice.recording ? "recording" : transcribing ? "busy" : "idle";
  const autoTurn = useInterviewAutoTurn({ active: screen === "question", voice, turns, recorderState, toggleRecording });
  const controls = {
    micDisabled: turns.busy || recorderState === "busy" || turns.showRetry,
    sideDisabled: turns.busy || recorderState !== "idle",
  };

  return {
    screen,
    begin,
    backToSetup,
    startError,
    handoffNotice,
    permissionStatus,
    enableMic,
    startInterview,
    getReady: { secondsLeft, skip },
    endByButton,
    toggleRecording,
    remainingSeconds,
    recStatus,
    recorderState,
    autoTurn,
    controls,
    chat,
    voice,
    confirm,
    turns,
    result,
    retryResult,
    duration,
  };
}
