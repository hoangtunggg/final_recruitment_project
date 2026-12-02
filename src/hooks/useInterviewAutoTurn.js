// Hands-free answering for the voice-only interview, built on the mic level the page already measures (no extra API):
// - the recording starts by itself once the AI has finished reading the question (once per reading, so a "no speech"
//   result never loops into a new recording); the mic button still works by hand;
// - it stops by itself after SILENCE_STOP_MS of silence, but only once the candidate has actually spoken for
//   MIN_SPEECH_MS (thinking before answering is never cut off); the last COUNTDOWN_MS are shown as a countdown and
//   speaking again cancels it;
// - after NO_SPEECH_HINT_MS without speech the status line says "take your time" instead of sending anything.
import { useEffect, useRef, useState } from "react";

const SPEECH_LEVEL = 2; // mic level 0-4 (useInterviewVoice); background noise stays at 0-1
const TICK_MS = 200;
const MIN_SPEECH_MS = 1500;
const SILENCE_STOP_MS = 5000;
const COUNTDOWN_MS = 2000;
const NO_SPEECH_HINT_MS = 30000;
const AUTO_START_DELAY_MS = 600;

/**
 * @param active        the live interview screen is shown
 * @param voice         useInterviewVoice()
 * @param turns         useInterviewTurns()
 * @param recorderState "idle" | "recording" | "busy"
 * @param toggleRecording  starts (or stops) a recording, like the mic button
 * @returns {{ autoStopIn: number|null, needsTime: boolean }}
 */
export default function useInterviewAutoTurn({ active, voice, turns, recorderState, toggleRecording }) {
  const [autoStopIn, setAutoStopIn] = useState(null);
  const [needsTime, setNeedsTime] = useState(false);
  const levelRef = useRef(0);
  const startedForReadingRef = useRef(false);
  // `voice` is a new object on every render (the mic level updates every 120 ms): read it through refs so the timers
  // below are not restarted on each render.
  const voiceRef = useRef(voice);
  const toggleRef = useRef(toggleRecording);
  levelRef.current = voice.micLevel;
  voiceRef.current = voice;
  toggleRef.current = toggleRecording;

  // A new reading of the question re-arms the one-shot auto start.
  useEffect(() => {
    if (voice.speakState === "loading") startedForReadingRef.current = false;
  }, [voice.speakState]);

  // Auto start once the question has been read (or could not be played).
  const readDone = voice.speakState === "ended" || voice.speakState === "failed";
  const canStart = active && readDone && !turns.busy && !turns.showRetry && recorderState === "idle" && voice.isReady();
  useEffect(() => {
    if (!canStart || startedForReadingRef.current) return undefined;
    const id = setTimeout(() => {
      if (startedForReadingRef.current || voiceRef.current.isRecording()) return;
      startedForReadingRef.current = true;
      toggleRef.current();
    }, AUTO_START_DELAY_MS);
    return () => clearTimeout(id);
  }, [canStart]);

  // Auto stop on silence after speech.
  useEffect(() => {
    if (recorderState !== "recording") {
      setAutoStopIn(null);
      setNeedsTime(false);
      return undefined;
    }
    const startedAt = Date.now();
    let speechMs = 0;
    let silenceSince = null;
    const id = setInterval(() => {
      const now = Date.now();
      if (levelRef.current >= SPEECH_LEVEL) {
        speechMs += TICK_MS;
        silenceSince = null;
        setAutoStopIn(null);
        setNeedsTime(false);
        return;
      }
      silenceSince ??= now;
      if (speechMs < MIN_SPEECH_MS) {
        setNeedsTime(now - startedAt >= NO_SPEECH_HINT_MS);
        return;
      }
      const silent = now - silenceSince;
      if (silent >= SILENCE_STOP_MS) {
        clearInterval(id);
        setAutoStopIn(null);
        if (voiceRef.current.isRecording()) toggleRef.current(); // stops and sends, like pressing the red button
      } else if (silent >= SILENCE_STOP_MS - COUNTDOWN_MS) {
        setAutoStopIn(Math.ceil((SILENCE_STOP_MS - silent) / 1000));
      }
    }, TICK_MS);
    return () => clearInterval(id);
  }, [recorderState]);

  return { autoStopIn, needsTime };
}
