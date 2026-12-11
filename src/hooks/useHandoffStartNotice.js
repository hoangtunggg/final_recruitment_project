// The "started without the review" line: set when the start answered `X-Handoff-Status: unavailable`.
// Only a start that sent `handoff_review_id` listens to the header; nothing here holds review content.
import { useCallback, useMemo, useState } from "react";
import { startNoticeVisible } from "../utils/interview-handoff/handoff-wiring";

export default function useHandoffStartNotice() {
  const [status, setStatus] = useState(null); // null | "unavailable" | "dismissed"
  const reset = useCallback(() => setStatus(null), []);
  const dismiss = useCallback(() => setStatus("dismissed"), []);
  const set = useCallback((next) => setStatus(next), []); // fed by startRequestOptions(body, set)
  return useMemo(() => ({ visible: startNoticeVisible(status), dismiss, reset, set }), [status, dismiss, reset, set]);
}
