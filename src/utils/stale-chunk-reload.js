// After a deploy, an open tab still asks for the old page files, which are gone: the next page it opens cannot load.
// Reloading gets the new version, so it is done once, automatically, unless that would lose something.

const KEY = "stale-chunk-reload-at";
const MIN_GAP_MS = 60 * 1000; // a second failure this soon means reloading does not help: show the message instead

/** @param {{now: number, last: number, busy: boolean}} state `busy` = unsaved edits or a running interview */
export const shouldAutoReload = ({ now, last, busy }) => !busy && !(now - last < MIN_GAP_MS);

/** Asks the page's own "leave site?" guards (useLeaveGuard, useInterviewLeaveGuard) whether something would be lost. */
export const hasUnsavedWork = (target) => {
  const probe = new Event("beforeunload", { cancelable: true });
  target.dispatchEvent(probe);
  return probe.defaultPrevented;
};

let reloading = false;
export const isReloading = () => reloading;

const readLast = (storage) => {
  try {
    return Number(storage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
};

/** Vite fires `vite:preloadError` when a page file cannot be loaded. The error still reaches PageErrorBoundary. */
export const installStaleChunkReload = (win = window) => {
  win.addEventListener("vite:preloadError", () => {
    const now = Date.now();
    if (!shouldAutoReload({ now, last: readLast(win.sessionStorage), busy: hasUnsavedWork(win) })) return;
    try {
      win.sessionStorage.setItem(KEY, String(now));
    } catch {
      return; // without the mark this could reload forever
    }
    reloading = true;
    win.location.reload();
  });
};
