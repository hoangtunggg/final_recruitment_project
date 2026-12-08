// Decides what the startup auth check (GET /api/auth/me) does with a stored token.
// Only a 401 means the token is bad. A network error, a timeout, a 429 from the gateway's rate limit or a 5xx says
// nothing about the token: logging out there threw users (and parallel E2E runs) back to /login on a transient blip.

/** @returns {boolean} true when the error proves the stored token is invalid or expired. */
export const isRejectedToken = (error) => error?.response?.status === 401;

/** The user saved by the last login (localStorage "user"), or null when missing or unreadable. */
export const readCachedUser = (storage) => {
  try {
    const raw = storage?.getItem("user");
    if (!raw || raw === "undefined" || raw === "null") return null;
    const user = JSON.parse(raw);
    return user && typeof user === "object" ? user : null;
  } catch {
    return null;
  }
};

/**
 * @returns {{ action: "logout" } | { action: "keep", user: object | null }}
 *   logout: the server rejected the token; keep: transient failure, stay signed in with the cached user.
 */
export const authCheckErrorOutcome = (error, storage) =>
  isRejectedToken(error) ? { action: "logout" } : { action: "keep", user: readCachedUser(storage) };
