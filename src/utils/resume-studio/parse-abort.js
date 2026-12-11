// One AbortController per parse request: a new request cancels the previous one, and leaving the screen cancels the current one
// (the server then frees the OCR slot). After dispose() nothing may start: next() returns an already aborted signal.
export function createParseAbort() {
  let current = null;
  let disposed = false;
  return {
    next() {
      current?.abort();
      current = new AbortController();
      if (disposed) current.abort();
      return current.signal;
    },
    /** The request finished by itself: a later dispose() must not touch it. */
    settle(signal) {
      if (current?.signal === signal) current = null;
    },
    dispose() {
      disposed = true;
      current?.abort();
      current = null;
    },
  };
}
