// One AbortController per parse request: a new request cancels the previous one, leaving the screen cancels the current one
// (the server then frees the OCR slot), and the Cancel button aborts it without ending the controller.
// After dispose() nothing may start: next() returns an already aborted signal.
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
    /** The user gave up: abort the running request; a new parse may start afterwards. */
    cancel() {
      current?.abort();
      current = null;
    },
    dispose() {
      disposed = true;
      current?.abort();
      current = null;
    },
  };
}

/**
 * Effect body for the hook: makes the controller inside the effect and returns the cleanup. React StrictMode runs
 * effect -> cleanup -> effect on the same ref, so each run must own a fresh controller (a disposed one would abort every parse).
 */
export function attachParseAbort(ref) {
  const abort = createParseAbort();
  ref.current = abort;
  return () => abort.dispose();
}

/** Runs `parse(file, signal)` with the controller's next signal and marks it settled afterwards. */
export async function runParse(abort, parse, file) {
  const signal = abort.next();
  try {
    return await parse(file, signal);
  } finally {
    abort.settle(signal);
  }
}

/** True for the error fetch throws when the request was aborted (cancel or leaving the screen). */
export const isParseAbort = (error) => error?.name === "AbortError";
