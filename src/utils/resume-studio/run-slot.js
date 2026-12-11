// One abortable run at a time (pure, no React; only AbortController).

/**
 * `begin()` supersedes the previous run; `run.live(isCurrent)` is false once the run was aborted, superseded or its ticket is
 * stale; `run.end()` frees the slot (true only for the newest run); `dispose()` is the unmount cleanup.
 */
export function createRunSlot() {
  let current = null;
  const abort = () => {
    if (!current) return false;
    current.abort();
    current = null;
    return true;
  };
  return {
    get active() {
      return current !== null;
    },
    begin() {
      abort();
      const mine = new AbortController();
      current = mine;
      return {
        signal: mine.signal,
        live: (isCurrent = true) => current === mine && !mine.signal.aborted && isCurrent === true,
        end() {
          if (current !== mine) return false;
          current = null;
          return true;
        },
      };
    },
    abort,
    dispose: abort,
  };
}
