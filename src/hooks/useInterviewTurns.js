// Question / answer loop of the interview (ported from interview-turn.js): streams each question into an AI
// bubble (SSE), tracks topic progress, sends the spoken answers (voice only), retries failed sends, and asks before
// treating "I want to stop" as the end of the session. Session data (plan, state, turns, pending turn ...) is
// kept in `sRef` because the async handlers below must always see the latest values.
import { useCallback, useState } from "react";
import { elapsedSeconds } from "../components/interview/interview-format";
import { canRetryTurn, describeInterviewError, isUnauthorized } from "../services/interviewErrors";
import { wantsToStop } from "../services/interviewStopIntent";
import useInterviewQuestionStream from "./useInterviewQuestionStream";

export default function useInterviewTurns({
  sRef,
  chat,
  voice,
  confirm,
  finalizeSession,
  onUnauthorized,
  setRecStatus,
  setTranscribing,
}) {
  const [busy, setBusy] = useState(false); // AI is working: inputs locked
  const [chatStatus, setChatStatus] = useState(null);
  const [showRetry, setShowRetry] = useState(false);
  const { speak, stopSpeaking, isReady } = voice;
  const { progress, resetProgress, showTurnNumber, streamQuestion } = useInterviewQuestionStream({ sRef, chat });

  /** A new question has fully arrived: unlock the mic and read it aloud. */
  const showQuestion = useCallback(
    (done) => {
      const S = sRef.current;
      if (S.ended) return;
      S.question = done.question;
      S.turn = done.turn;
      showTurnNumber(done.turn.turn_number);
      setBusy(false);
      setChatStatus(null);
      // Microphone or voice-service lost: the mic button reconnects them (useInterviewVoiceAnswer).
      setRecStatus(isReady() ? null : { key: "rec.voiceLost", tone: "warn" });
      speak(done.question);
    },
    [sRef, isReady, setRecStatus, showTurnNumber, speak]
  );

  /** Locks the inputs while the first question is prepared. */
  const beginPreparing = useCallback(() => {
    setBusy(true);
    setChatStatus({ key: "chat.preparing" });
    resetProgress();
    setShowRetry(false);
  }, [resetProgress]);

  /** Sends S.pending (also the "send again" button: ai-service replays a turn it already finished). */
  const runNextTurn = useCallback(async () => {
    const S = sRef.current;
    const { answer: sent, source, metrics, bubbleId, body } = S.pending;
    const turn = S.turn;
    setShowRetry(false);
    setBusy(true);
    setChatStatus({ key: "chat.listening" });
    try {
      const done = await streamQuestion("next-turn", body);
      if (S.ended) return; // ended while the AI was busy: the report already ran without this turn
      S.turns.push({
        turn_number: turn.turn_number,
        phase: turn.phase,
        topic_id: turn.topic_id,
        turn_kind: turn.turn_kind,
        difficulty: turn.difficulty,
        question: S.question,
        answer: sent,
        answer_source: source,
        evaluation: done.evaluation,
      });
      if (source === "voice" && metrics) S.voiceMetrics.push(metrics);
      S.state = done.state;
      S.pending = null;
      if (done.session_end) {
        finalizeSession(false);
        return;
      }
      showQuestion(done);
    } catch (error) {
      if (S.ended) return;
      if (isUnauthorized(error)) {
        onUnauthorized();
        return;
      }
      setBusy(false);
      setTranscribing(false);
      if (error.code?.startsWith("voice_")) {
        // ai-service did not count the turn (e.g. only filler words): the candidate answers again.
        S.pending = null;
        chat.markRejected(bubbleId, { key: "chat.notCounted" });
        setChatStatus(null);
        setRecStatus({ key: "rec.noSpeechCounted", tone: "warn" });
        return;
      }
      if (!canRetryTurn(error)) {
        // Sending the same answer again would fail the same way: answer again or end the session.
        S.pending = null;
        chat.markRejected(bubbleId, { key: "chat.notSent" });
        setChatStatus(describeInterviewError(error));
        return;
      }
      setShowRetry(true); // keep the exact body so "send again" is idempotent
      setChatStatus(describeInterviewError(error));
    }
  }, [sRef, chat, streamQuestion, finalizeSession, showQuestion, onUnauthorized, setRecStatus, setTranscribing]);

  /** One spoken answer (the transcript of a recording) becomes a turn. bubbleId = its read-only bubble. */
  const submitTurn = useCallback(
    async (text, source, metrics, bubbleId) => {
      const S = sRef.current;
      if (S.ended) return;
      if (wantsToStop(text)) {
        setBusy(true);
        const stop = await confirm.ask({
          titleKey: "stop.title",
          textKey: "stop.text",
          okKey: "stop.ok",
          cancelKey: "stop.cancel",
        });
        if (S.ended) return; // ended elsewhere while the dialog was open
        if (stop) {
          chat.addNote(bubbleId, { key: "chat.stopped" });
          finalizeSession(true);
          return;
        }
      }
      stopSpeaking();
      // ai-service keeps plan / state / question / topic turns in the session checkpoint: only the new part of the turn is sent.
      S.pending = {
        answer: text,
        source,
        metrics,
        bubbleId,
        body: {
          session_id: S.sid,
          turn_number: S.turn.turn_number,
          answer: text,
          elapsed_seconds: elapsedSeconds(S.startedAt),
          answer_source: source,
        },
      };
      await runNextTurn();
    },
    [sRef, chat, confirm, finalizeSession, stopSpeaking, runNextTurn]
  );

  const replayQuestion = useCallback(() => speak(sRef.current.question), [sRef, speak]);

  return {
    progress,
    busy,
    chatStatus,
    setChatStatus,
    showRetry,
    beginPreparing,
    streamQuestion,
    showQuestion,
    submitTurn,
    runNextTurn,
    replayQuestion,
  };
}
