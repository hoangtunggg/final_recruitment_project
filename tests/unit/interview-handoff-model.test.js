import assert from "node:assert/strict";
import { test } from "node:test";
import { handoffEntry, interviewHandoffUrl } from "../../src/utils/interview-handoff/handoff-entry.js";
import {
  handoffBlocking,
  handoffErrorOf,
  handoffNoticeState,
  handoffStatusOf,
  parseHandoffParams,
} from "../../src/utils/interview-handoff/handoff-setup.js";

const R = "0a1b2c3d-1111-4222-8333-444455556666";
const J = "9f8e7d6c-aaaa-4bbb-8ccc-ddddeeeeffff";

test("interviewHandoffUrl carries only jobId and reviewId", () => {
  assert.equal(interviewHandoffUrl({ reviewId: R, jobId: J }), `/interview?jobId=${J}&reviewId=${R}`);
  assert.equal(interviewHandoffUrl({ reviewId: R }), `/interview?reviewId=${R}`);
  assert.equal(interviewHandoffUrl({ reviewId: R, jobId: null }), `/interview?reviewId=${R}`);
  assert.equal(interviewHandoffUrl({ reviewId: R, jobId: "nope" }), `/interview?reviewId=${R}`);
  assert.equal(
    interviewHandoffUrl({ reviewId: R.toUpperCase(), jobId: J.toUpperCase(), skill: "Kafka", text: "cv" }),
    `/interview?jobId=${J}&reviewId=${R}`
  );
  assert.equal(interviewHandoffUrl({ reviewId: "x" }), null);
  assert.equal(interviewHandoffUrl({}), null);
  assert.equal(interviewHandoffUrl(null), null);
});

const caps = { review_version: "rv1", features: { interview_handoff: true } };
const review = (over = {}) => ({
  reviewId: R,
  jobId: J,
  jdStatus: "current",
  result: { review_version: "rv1", interview_handoff: { focus_topics: [] } },
  ...over,
});
const ok = { flag: true, capabilities: caps, review: review(), docFresh: true, dirty: false, running: false };

test("handoffEntry: enabled when every rule passes", () => {
  const e = handoffEntry(ok);
  assert.deepEqual(e, { show: true, enabled: true, reason: null, to: `/interview?jobId=${J}&reviewId=${R}` });
  assert.equal(handoffEntry({ ...ok, review: review({ jdStatus: null, jobId: null }) }).enabled, true);
});

test("handoffEntry: hidden when flag, capability, review or id is missing", () => {
  const hidden = { show: false, enabled: false, reason: null, to: null };
  assert.deepEqual(handoffEntry({ ...ok, flag: false }), hidden);
  assert.deepEqual(handoffEntry({ ...ok, capabilities: { features: { interview_handoff: false } } }), hidden);
  assert.deepEqual(handoffEntry({ ...ok, capabilities: null }), hidden);
  assert.deepEqual(handoffEntry({ ...ok, review: null }), hidden);
  assert.deepEqual(handoffEntry({ ...ok, review: review({ reviewId: "bad" }) }), hidden);
  assert.deepEqual(handoffEntry(undefined), hidden);
});

test("handoffEntry: reasons in order, button disabled with no link", () => {
  const why = (over) => {
    const e = handoffEntry({ ...ok, ...over });
    assert.equal(e.show, true);
    assert.equal(e.enabled, false);
    assert.equal(e.to, null);
    return e.reason;
  };
  const all = { running: true, dirty: true, docFresh: false, review: review({ jdStatus: "stale", result: {} }) };
  assert.equal(why(all), "running");
  assert.equal(why({ ...all, running: false }), "dirty");
  assert.equal(why({ ...all, running: false, dirty: false }), "document_stale");
  assert.equal(why({ ...all, running: false, dirty: false, docFresh: true }), "jd_stale");
  assert.equal(why({ review: review({ jdStatus: "unknown" }) }), "jd_unknown");
  assert.equal(why({ review: review({ result: { review_version: "rv1", interview_handoff: null } }) }), "review_again");
  assert.equal(why({ review: review({ result: { review_version: "rv1", interview_handoff: [] } }) }), "review_again");
  assert.equal(why({ review: review({ result: { review_version: "old", interview_handoff: {} } }) }), "review_again");
});

test("handoffEntry: version check only when both versions are strings", () => {
  const noCapVersion = { ...ok, capabilities: { features: { interview_handoff: true } } };
  assert.equal(handoffEntry(noCapVersion).enabled, true);
  const noResultVersion = { ...ok, review: review({ result: { interview_handoff: {} } }) };
  assert.equal(handoffEntry(noResultVersion).enabled, true);
});

test("parseHandoffParams keeps only uuids, lower-cased", () => {
  const p = (q) => parseHandoffParams(new URLSearchParams(q));
  assert.deepEqual(p(`jobId=${J}&reviewId=${R}`), { jobId: J, reviewId: R });
  assert.deepEqual(p(`jobId=${J.toUpperCase()}&reviewId=${R.toUpperCase()}`), { jobId: J, reviewId: R });
  assert.deepEqual(p(""), { jobId: null, reviewId: null });
  assert.deepEqual(p("reviewId=abc&jobId=1"), { jobId: null, reviewId: null });
  assert.deepEqual(p(`reviewId=${R}'%20OR%201=1`), { jobId: null, reviewId: null });
  assert.deepEqual(p(`reviewId=<script>&jobId=${J}`), { jobId: J, reviewId: null });
  assert.deepEqual(parseHandoffParams(null), { jobId: null, reviewId: null });
});

test("handoffNoticeState matrix", () => {
  const granted = { granted: true, notice_version: "handoff-v1" };
  const base = {
    reviewId: R,
    removed: false,
    loading: false,
    failed: false,
    capabilities: caps,
    studioConsent: { granted: true },
    handoffConsent: granted,
  };
  const s = (over) => handoffNoticeState({ ...base, ...over });
  assert.equal(s({}), "ready");
  assert.equal(s({ reviewId: null }), "removed");
  assert.equal(s({ removed: true }), "removed");
  assert.equal(s({ loading: true }), "loading");
  assert.equal(s({ failed: true }), "unavailable");
  assert.equal(s({ capabilities: { features: { interview_handoff: false } } }), "unavailable");
  assert.equal(s({ capabilities: undefined }), "unavailable");
  assert.equal(s({ handoffConsent: { available: false } }), "unavailable");
  assert.equal(s({ studioConsent: { granted: false } }), "needs_studio_consent");
  assert.equal(s({ studioConsent: undefined }), "needs_studio_consent");
  assert.equal(s({ handoffConsent: { granted: false, notice_version: "handoff-v1" } }), "needs_consent");
  assert.equal(s({ handoffConsent: { granted: false, notice_version: "handoff-v2" } }), "outdated");
  assert.equal(s({ handoffConsent: { granted: true, notice_version: "handoff-v2" } }), "outdated");
});

test("handoffBlocking blocks Continue until the user agrees or removes", () => {
  for (const state of ["loading", "needs_studio_consent", "needs_consent", "outdated"]) assert.equal(handoffBlocking(state), true, state);
  for (const state of ["ready", "unavailable", "removed"]) assert.equal(handoffBlocking(state), false, state);
});

test("handoffStatusOf reads X-Handoff-Status", () => {
  assert.equal(handoffStatusOf(new Headers({ "X-Handoff-Status": "unavailable" })), "unavailable");
  assert.equal(handoffStatusOf(new Headers({ "x-handoff-status": "unavailable" })), "unavailable");
  assert.equal(handoffStatusOf(new Headers({ "X-Handoff-Status": "ok" })), null);
  assert.equal(handoffStatusOf(new Headers()), null);
  assert.equal(handoffStatusOf(null), null);
  assert.equal(handoffStatusOf({}), null);
});

test("handoffErrorOf maps the 7 codes to an action", () => {
  const err = (status, code, details) => Object.assign(new Error(code), { status, code, details });
  const e = (...a) => handoffErrorOf(err(...a));
  assert.deepEqual(e(403, "handoff_consent_required", { missing: ["interview_handoff"] }), { code: "handoff_consent_required", reason: null, action: "consent" });
  assert.equal(e(403, "handoff_consent_required", { reason: "revoked" }).reason, "revoked");
  assert.deepEqual(e(404, "handoff_review_not_found"), { code: "handoff_review_not_found", reason: null, action: "remove" });
  for (const reason of ["document_changed", "review_version", "no_handoff", "jd_changed"]) {
    assert.deepEqual(e(409, "review_stale", { reason }), { code: "review_stale", reason, action: "review_again" });
  }
  assert.equal(e(409, "review_stale").reason, null);
  assert.equal(e(409, "review_stale", { reason: "<b>x</b>" }).reason, null);
  assert.equal(e(409, "handoff_job_mismatch").action, "remove");
  assert.equal(e(422, "invalid_handoff").action, "remove");
  assert.equal(e(409, "handoff_retry_mismatch").action, "retry");
  assert.equal(e(503, "handoff_check_unavailable").action, "retry");
  assert.equal(e(409, "session_id_reused"), null);
  assert.equal(e(429, "interview_quota_exceeded"), null);
  assert.equal(handoffErrorOf(null), null);
  assert.equal(handoffErrorOf(new TypeError("net")), null);
});
