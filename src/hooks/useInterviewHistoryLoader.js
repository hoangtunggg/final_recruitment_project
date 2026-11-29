// Loads one history request (list or one session) with loading / error states and a manual reload.
//   state = { phase: "loading" } | { phase: "ready", data } | { phase: "error", notFound }
// `load(signal)` must be stable (useCallback): a new function means a new request. A 401 goes to onUnauthorized.
import { useCallback, useEffect, useState } from "react";
import { isUnauthorized } from "../services/interviewErrors";

export default function useInterviewHistoryLoader(load, onUnauthorized) {
  const [state, setState] = useState({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal)
      .then((data) => setState({ phase: "ready", data }))
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (isUnauthorized(error)) onUnauthorized();
        else setState({ phase: "error", notFound: error.status === 404 });
      });
    return () => controller.abort();
  }, [load, onUnauthorized, attempt]);

  const reload = useCallback(() => {
    setState({ phase: "loading" });
    setAttempt((count) => count + 1);
  }, []);

  return { state, reload };
}
