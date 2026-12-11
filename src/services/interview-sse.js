// Reads a Server-Sent Events response of the interview API. Kept free of browser-only imports so node --test loads it.
import { InterviewApiError } from "./interview-api-error.js";

/**
 * Calls onResponse(response) once (headers are readable before the first byte), then onEvent(name, payload) per event.
 * Resolves with the payload of the `done` event and throws on an `error` event or a stream cut before `done`.
 */
export async function consumeSse(response, onEvent, onResponse) {
  onResponse?.(response);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let done = null;
  try {
    for (;;) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      buffer += decoder.decode(value, { stream: true });
      let end;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        let name = "";
        let data = "{}";
        for (const line of block.split("\n")) {
          if (line.startsWith("event: ")) name = line.slice(7);
          else if (line.startsWith("data: ")) data = line.slice(6);
        }
        const payload = JSON.parse(data);
        if (name === "error") {
          throw new InterviewApiError(payload.message, { code: payload.errorCode, stream: true });
        }
        if (name === "done") done = payload;
        onEvent(name, payload);
      }
    }
  } finally {
    // Error event, bad JSON or a throwing handler: stop reading so the upstream LLM stream is cancelled too.
    reader.cancel().catch(() => {});
  }
  if (!done) throw new InterviewApiError("stream_cut", { stream: true });
  return done;
}
