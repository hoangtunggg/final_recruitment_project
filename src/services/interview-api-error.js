// Error type and response parser of the interview/CV Studio HTTP client. Kept free of browser-only imports
// (no apiConfig) so Node's test runner can load it.

/** Error carrying what the UI needs: HTTP status, machine code, the API's own (Vietnamese) message and `details`. */
export class InterviewApiError extends Error {
  constructor(message, { status, code, serverMessage, details, stream = false } = {}) {
    super(message);
    this.name = "InterviewApiError";
    this.status = status;
    this.code = code;
    this.serverMessage = serverMessage;
    this.details = details; // optional object, e.g. {current_revision} (409) or {limit} (413)
    this.stream = stream; // true: the SSE stream broke or reported an error event
  }
}

// ai-service errors look like {error: "<code>", message: "<vi text>", details?}; interview/resume-service ones like
// {success: false, error: "<english text>", code?: "<code>", details?}. Gateway 502/504 pages may not be JSON at all.
export async function toApiError(response) {
  const raw = await response.text();
  let body = {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") body = parsed;
  } catch {
    /* not JSON */
  }
  const looksLikeCode = typeof body.error === "string" && /^[a-z][a-z0-9_]*$/.test(body.error);
  const code = body.code || (looksLikeCode ? body.error : undefined);
  const serverMessage = typeof body.message === "string" ? body.message : undefined;
  const details =
    body.details && typeof body.details === "object" && !Array.isArray(body.details) ? body.details : undefined;
  return new InterviewApiError(serverMessage || `HTTP ${response.status}`, {
    status: response.status,
    code,
    serverMessage,
    details,
  });
}
