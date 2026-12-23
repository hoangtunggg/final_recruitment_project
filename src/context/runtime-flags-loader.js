// Asks the public flag endpoint once and never throws: any problem means "use the build values" (spec 021 US4 AS2, FR-016).
export const RUNTIME_FLAGS_TIMEOUT_MS = 2000;

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * @param {(options: { signal: AbortSignal }) => Promise<{ flags?: object }>} fetchPublic one request, rejects on a network or HTTP error
 * @returns {Promise<object|null>} the `flags` object of the answer, or null when the call failed, took longer than timeoutMs, or the
 *   answer is not `{ flags: { ... } }`. Which flags are usable is decided by resolveFlags.
 */
export async function loadRuntimeFlags(fetchPublic, { timeoutMs = RUNTIME_FLAGS_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let timer;
  const tooSlow = new Promise((resolve) => {
    timer = setTimeout(() => { controller.abort(); resolve(null); }, timeoutMs);
  });
  try {
    const body = await Promise.race([fetchPublic({ signal: controller.signal }), tooSlow]);
    return isPlainObject(body?.flags) ? body.flags : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

let startup = null;
/** The one call of this page load: every caller (a second mount in StrictMode, a remount) gets the same promise. */
export const loadRuntimeFlagsOnce = (fetchPublic) => (startup ??= loadRuntimeFlags(fetchPublic));
