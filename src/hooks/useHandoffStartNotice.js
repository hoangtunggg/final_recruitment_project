// The "started without the review" line: set when the start answered `X-Handoff-Status: unavailable`.
// Only a start that sent `handoff_review_id` listens to the header; nothing here holds review content.
import { useCallback, useMemo, useState } from "react";
import { handoffStatusOf } from "../utils/interview-handoff/handoff-setup";

export default function useHandoffStartNotice() {
  const [status, setStatus] = useState(null); // null | "unavailable" | "dismissed"
  const reset = useCallback(() => setStatus(null), []);
  const dismiss = useCallback(() => setStatus("dismissed"), []);
  /** `onResponse` for the start request of `body`, or undefined when the body carries no review id. */
  const responseHandlerFor = useCallback(
    (body) => (body?.handoff_review_id ? (response) => setStatus(handoffStatusOf(response?.headers)) : undefined),
    []
  );
  return useMemo(
    () => ({ visible: status === "unavailable", dismiss, reset, responseHandlerFor }),
    [status, dismiss, reset, responseHandlerFor]
  );
}
