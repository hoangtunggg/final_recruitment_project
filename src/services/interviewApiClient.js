// Low-level HTTP client of the AI interview page (ported from the AI repo's interview-api.js).
// Everything goes through the JobPortal gateway:  ${API_URL}/interviews/ai/<x>  (ai-service),
// ${API_URL}/interviews/voice/<x> (voice-service), ${API_URL}/interviews/quota and ${API_URL}/interviews/history.
// The browser only ever sends the user's JWT; the internal tokens of the AI services stay in interview-service.
import { API_URL } from "../utils/apiConfig";
import { InterviewApiError, toApiError } from "./interview-api-error";

export { InterviewApiError }; // old callers keep importing it from here

export const aiUrl = (path) => `${API_URL}/interviews/ai/${path}`;
export const voiceUrl = (path) => `${API_URL}/interviews/voice/${path}`;
export const quotaUrl = () => `${API_URL}/interviews/quota`;
/** Past interviews of the signed-in user: the list, or one session with its report and answers. */
export const historyUrl = (sessionId) =>
  `${API_URL}/interviews/history${sessionId ? `/${encodeURIComponent(sessionId)}` : ""}`;
/** CV Studio: interview-service BFF (parse, review, rewrite, quota) and resume-service (documents, consent). */
export const cvStudioUrl = (path) => `${API_URL}/interviews/cv-studio/${path}`;
export const studioResumeUrl = (path) => `${API_URL}/resumes/studio/${path}`;
export const jobUrl = (id) => `${API_URL}/jobs/${encodeURIComponent(id)}`;

const authHeaders = (json) => {
  const headers = json ? { "Content-Type": "application/json" } : {};
  const token = localStorage.getItem("token");
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw await toApiError(response);
  return response;
}

export async function getJson(url, signal) {
  const response = await request(url, { headers: authHeaders(false), signal });
  return response.json();
}

export async function postJson(url, body, signal) {
  const response = await request(url, {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(body),
    signal,
  });
  return response.json();
}

export async function putJson(url, body, signal) {
  const response = await request(url, {
    method: "PUT",
    headers: authHeaders(true),
    body: JSON.stringify(body),
    signal,
  });
  return response.json();
}

export async function deleteJson(url, signal) {
  const response = await request(url, { method: "DELETE", headers: authHeaders(false), signal });
  return response.json().catch(() => ({}));
}

/** multipart upload: the browser sets the boundary, so no Content-Type here. */
export async function postForm(url, form, signal) {
  const response = await request(url, {
    method: "POST",
    headers: authHeaders(false),
    body: form,
    signal,
  });
  return response.json();
}

/** POST that returns a binary body (TTS audio). */
export async function postForBlob(url, body, signal) {
  const response = await request(url, {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(body),
    signal,
  });
  return response.blob();
}

/**
 * POST + read Server-Sent Events (EventSource cannot POST). Calls onEvent(name, payload) per event,
 * resolves with the payload of the `done` event and throws on an `error` event or a stream cut before `done`.
 */
export async function postSse(url, body, onEvent, signal) {
  const response = await request(url, {
    method: "POST",
    headers: authHeaders(true),
    body: JSON.stringify(body),
    signal,
  });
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
          throw new InterviewApiError(payload.message, {
            code: payload.errorCode,
            stream: true,
          });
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
