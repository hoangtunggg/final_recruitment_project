// Get-ready countdown between "the first question is ready" and the moment the interview starts.
// run() resolves exactly once: true when the time is up or the candidate skips, false when the page is left (so the
// caller never starts reading a question on another page). Based on a deadline: background tabs throttle timers.
import { useCallback, useEffect, useRef, useState } from "react";

const GET_READY_SECONDS = 15;
const TICK_MS = 250;

export default function useInterviewCountdown() {
  const [secondsLeft, setSecondsLeft] = useState(null); // null while no countdown is running
  const settleRef = useRef(null);

  const run = useCallback(
    (seconds = GET_READY_SECONDS) =>
      new Promise((resolve) => {
        settleRef.current?.(false);
        const deadline = Date.now() + seconds * 1000;
        const timer = setInterval(() => {
          const left = Math.ceil((deadline - Date.now()) / 1000);
          if (left <= 0) settleRef.current?.(true);
          else setSecondsLeft(left);
        }, TICK_MS);
        settleRef.current = (completed) => {
          settleRef.current = null;
          clearInterval(timer);
          setSecondsLeft(null);
          resolve(completed);
        };
        setSecondsLeft(seconds);
      }),
    []
  );

  const skip = useCallback(() => settleRef.current?.(true), []);

  useEffect(() => () => settleRef.current?.(false), []);

  return { secondsLeft, run, skip };
}
