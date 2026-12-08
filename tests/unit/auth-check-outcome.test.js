import assert from "node:assert/strict";
import { test } from "node:test";
import { authCheckErrorOutcome, isRejectedToken, readCachedUser } from "../../src/context/auth-check-outcome.js";

const storage = (value) => ({ getItem: (key) => (key === "user" ? value : null) });
const httpError = (status) => ({ response: { status } });

test("only a 401 from /auth/me logs out", () => {
  assert.equal(isRejectedToken(httpError(401)), true);
  for (const error of [httpError(429), httpError(500), httpError(502), httpError(403), new Error("Network Error"), null]) {
    assert.equal(isRejectedToken(error), false);
  }
  assert.deepEqual(authCheckErrorOutcome(httpError(401), storage('{"id":"u1"}')), { action: "logout" });
});

test("a transient failure keeps the session with the user cached at login", () => {
  assert.deepEqual(authCheckErrorOutcome(httpError(429), storage('{"id":"u1","role":"admin"}')), {
    action: "keep",
    user: { id: "u1", role: "admin" },
  });
  assert.deepEqual(authCheckErrorOutcome(new Error("timeout"), storage(null)), { action: "keep", user: null });
});

test("a missing or corrupt cached user reads as null", () => {
  for (const raw of [null, "", "undefined", "null", "{not json", '"a string"']) {
    assert.equal(readCachedUser(storage(raw)), null, String(raw));
  }
  assert.equal(readCachedUser(undefined), null);
});
