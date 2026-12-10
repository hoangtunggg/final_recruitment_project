import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Each decision the hooks / components take for the interview handoff lives in a pure function; the hooks only call them.
const W = await import("../../src/utils/interview-handoff/handoff-wiring.js").catch(() => ({}));
const N = await import("../../src/utils/resume-studio/consent-notice.js");
const E = await import("../../src/services/studio-errors.js");
const { consumeSse } = await import("../../src/services/interview-sse.js");
const src = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const ID = "123e4567-e89b-42d3-a456-426614174000";
const headers = (value) => new Headers(value ? { "X-Handoff-Status": value } : {});

test("handoffReviewIdFor: the review id exists only with the build flag", () => {
  assert.equal(W.handoffReviewIdFor({ flag: false, reviewId: ID }), null);
  assert.equal(W.handoffReviewIdFor({ flag: true, reviewId: ID }), ID);
  assert.equal(W.handoffReviewIdFor({ flag: true, reviewId: null }), null);
});

test("handoffQueriesEnabled: nothing is requested without a review id or after Remove", () => {
  assert.equal(W.handoffQueriesEnabled({ reviewId: null, removed: false }), false);
  assert.equal(W.handoffQueriesEnabled({ reviewId: ID, removed: true }), false);
  assert.equal(W.handoffQueriesEnabled({ reviewId: ID, removed: false }), true);
  assert.equal(W.handoffQueriesEnabled({ flag: false, reviewId: ID, removed: false }), false);
});

test("homeHandoffEnabled / homeHandoffGranted: the home page needs flag + cv_studio + granted", () => {
  assert.equal(W.homeHandoffEnabled({ flag: true, granted: true }), true);
  assert.equal(W.homeHandoffEnabled({ flag: false, granted: true }), false);
  assert.equal(W.homeHandoffEnabled({ flag: true, granted: false }), false);
  assert.equal(W.homeHandoffGranted({ flag: true, consent: { granted: true } }), true);
  assert.equal(W.homeHandoffGranted({ flag: true, consent: { granted: false } }), false);
  assert.equal(W.homeHandoffGranted({ flag: true, consent: { available: false } }), false);
  assert.equal(W.homeHandoffGranted({ flag: false, consent: { granted: true } }), false);
});

test("startHandoffState: the review id is sent only when the notice is ready", () => {
  assert.equal(W.startHandoffState({ state: "ready", reviewId: ID }), ID);
  for (const state of ["loading", "unavailable", "needs_studio_consent", "needs_consent", "outdated", "removed", undefined]) {
    assert.equal(W.startHandoffState({ state, reviewId: ID }), null, String(state));
  }
  assert.equal(W.startHandoffState({ state: "ready", reviewId: "junk" }), null);
});

test("handoffJobFailed: a failed job fetch blocks only while the handoff is active", () => {
  assert.equal(W.handoffJobFailed({ state: "ready", jobId: ID, jobState: "failed" }), true);
  assert.equal(W.handoffJobFailed({ state: "needs_consent", jobId: ID, jobState: "failed" }), true);
  assert.equal(W.handoffJobFailed({ state: "ready", jobId: ID, jobState: "loaded" }), false);
  assert.equal(W.handoffJobFailed({ state: "ready", jobId: null, jobState: "failed" }), false);
  assert.equal(W.handoffJobFailed({ state: "removed", jobId: ID, jobState: "failed" }), false);
  assert.equal(W.handoffJobFailed({ state: "unavailable", jobId: ID, jobState: "failed" }), false);
  assert.equal(W.handoffJobFailed({ state: undefined, jobId: ID, jobState: "failed" }), false);
});

test("canAcceptConsent: ticked, a server notice to agree to, not busy", () => {
  assert.equal(N.canAcceptConsent({ ticked: true, busy: false, version: "handoff-v1" }), true);
  assert.equal(N.canAcceptConsent({ ticked: false, busy: false, version: "handoff-v1" }), false);
  assert.equal(N.canAcceptConsent({ ticked: true, busy: true, version: "handoff-v1" }), false);
  assert.equal(N.canAcceptConsent({ ticked: true, busy: false, version: undefined }), false);
});

test("handoffGrantBody sends the notice version and refuses an empty one", () => {
  assert.deepEqual(N.handoffGrantBody("handoff-v1"), { notice_version: "handoff-v1" });
  assert.throws(() => N.handoffGrantBody(undefined));
  assert.throws(() => N.handoffGrantBody(""));
  assert.match(src("services/studioService.js"), /handoffGrantBody\(noticeVersion\)/);
});

test("isHandoffUnavailable: only 404 consent_purpose_unavailable", () => {
  assert.equal(E.isHandoffUnavailable({ status: 404, code: "consent_purpose_unavailable" }), true);
  assert.equal(E.isHandoffUnavailable({ status: 404, code: "document_not_found" }), false);
  assert.equal(E.isHandoffUnavailable({ status: 404 }), false);
  assert.equal(E.isHandoffUnavailable({ status: 500, code: "consent_purpose_unavailable" }), false);
  assert.equal(E.isHandoffUnavailable(null), false);
  assert.match(src("services/studioService.js"), /isHandoffUnavailable\(error\)/);
});

test("shouldRefreshHandoffConsent: re-read after a grant (ok or not) and after a revoke that worked", () => {
  assert.equal(W.shouldRefreshHandoffConsent("grant", "success"), true);
  assert.equal(W.shouldRefreshHandoffConsent("grant", "error"), true);
  assert.equal(W.shouldRefreshHandoffConsent("revoke", "success"), true);
  assert.equal(W.shouldRefreshHandoffConsent("revoke", "error"), false);
  assert.match(src("hooks/useHandoffConsent.js"), /shouldRefreshHandoffConsent\("revoke", "success"\)/);
  assert.match(src("hooks/useHandoffConsent.js"), /shouldRefreshHandoffConsent\("grant", "error"\)/);
});

test("refreshAfterStartError: only a consent problem re-reads the consents", () => {
  assert.equal(W.refreshAfterStartError({ action: "consent" }), true);
  for (const action of ["remove", "review_again", "retry"]) assert.equal(W.refreshAfterStartError({ action }), false);
  assert.equal(W.refreshAfterStartError(null), false);
  assert.match(src("components/interview/InterviewHandoffNotice.jsx"), /refreshAfterStartError\(error\)/);
});

test("startNoticeFromResponse: the header counts only for a start that sent a review id (also when the backend flag is off)", () => {
  assert.equal(W.startNoticeFromResponse({ body: { handoff_review_id: ID }, headers: headers("unavailable") }), "unavailable");
  assert.equal(W.startNoticeFromResponse({ body: { handoff_review_id: ID }, headers: headers("UNAVAILABLE".toLowerCase()) }), "unavailable");
  assert.equal(W.startNoticeFromResponse({ body: {}, headers: headers("unavailable") }), null);
  assert.equal(W.startNoticeFromResponse({ body: { handoff_review_id: ID }, headers: headers("other") }), null);
  assert.equal(W.startNoticeFromResponse({ body: { handoff_review_id: ID }, headers: headers() }), null);
});

test("startRequestOptions: the start request always carries onResponse when a review id is sent", () => {
  const seen = [];
  const withId = W.startRequestOptions({ handoff_review_id: ID }, (value) => seen.push(value));
  assert.equal(typeof withId.onResponse, "function");
  withId.onResponse(new Response("", { headers: headers("unavailable") }));
  withId.onResponse(new Response("", { headers: headers() }));
  assert.deepEqual(seen, ["unavailable", null]);
  assert.equal(W.startRequestOptions({ session_id: "x" }, () => {}).onResponse, undefined);
  assert.equal(Object.hasOwn(W.startRequestOptions({}, () => {}), "onResponse"), true);
});

test("responseHandlerForKind: only the first question listens to the response", () => {
  const handler = () => {};
  assert.equal(W.responseHandlerForKind("start", handler), handler);
  assert.equal(W.responseHandlerForKind("next-turn", handler), undefined);
  assert.match(src("hooks/useInterviewQuestionStream.js"), /responseHandlerForKind\(kind, onResponse\)/);
  assert.match(src("hooks/useInterviewSession.js"), /startRequestOptions\(body, /);
});

test("startNoticeVisible and withHandoff", () => {
  assert.equal(W.startNoticeVisible("unavailable"), true);
  for (const status of [null, "dismissed", "other", undefined]) assert.equal(W.startNoticeVisible(status), false);
  const described = { key: "setup.startFailed", tone: "error" };
  assert.deepEqual(W.withHandoff(described, { code: "review_stale", details: { reason: "jd_changed" } }), {
    ...described,
    handoff: { code: "review_stale", reason: "jd_changed", action: "review_again" },
  });
  assert.deepEqual(W.withHandoff(described, { code: "interview_quota_exceeded" }), { ...described, handoff: null });
  assert.match(src("hooks/useInterviewSession.js"), /withHandoff\(describeInterviewError\(/);
});

test("begin() resets the start notice", () => {
  const session = src("hooks/useInterviewSession.js");
  const begin = session.slice(session.indexOf("const begin = useCallback"), session.indexOf("const begin = useCallback") + 700);
  assert.match(begin, /handoffNotice\.reset\(\)/);
});

test("consumeSse cancels the reader on an error event and on a throwing handler", async () => {
  const enc = new TextEncoder();
  const make = (text) => {
    const state = { cancelled: false };
    const stream = new ReadableStream({
      start(c) { c.enqueue(enc.encode(text)); },
      cancel() { state.cancelled = true; },
    });
    return { state, response: new Response(stream) };
  };
  const bad = make('event: error\ndata: {"message":"x","errorCode":"c"}\n\n');
  await assert.rejects(consumeSse(bad.response, () => {}));
  assert.equal(bad.state.cancelled, true);
  const thrown = make('event: token\ndata: {"t":"a"}\n\n');
  await assert.rejects(consumeSse(thrown.response, () => { throw new Error("boom"); }));
  assert.equal(thrown.state.cancelled, true);
});
