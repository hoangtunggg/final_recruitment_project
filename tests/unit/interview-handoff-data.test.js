import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { describeInterviewError } from "../../src/services/interviewErrors.js";
import { consumeSse } from "../../src/services/interview-sse.js";
import { studioKeysFor } from "../../src/services/studio-query-keys.js";
import { buildStartBody, newSessionId } from "../../src/components/interview/interview-start.js";
import { INTERVIEW_HANDOFF_NOTICE_VERSION, handoffNoticeStatus } from "../../src/utils/resume-studio/consent-notice.js";

const src = (p) => readFileSync(new URL(`../../src/${p}`, import.meta.url), "utf8");
const R = "0a1b2c3d-1111-4222-8333-444455556666";
const S = {
  sid: "web-abcdefgh",
  track: "backend",
  level: "junior",
  duration: 15,
  cv: { skills: ["a"] },
  jd: { title: "t" },
  jobId: null,
  jobTitle: null,
};

test("start body without a review id is exactly the pre-handoff body (core interview unchanged)", () => {
  const old = (s) => ({
    session_id: s.sid,
    track: s.track,
    level: s.level,
    duration_minutes: s.duration,
    cv_profile: s.cv,
    jd_profile: s.jd,
    ...(s.jobId ? { job_id: s.jobId, job_title: s.jobTitle } : {}),
  });
  for (const s of [S, { ...S, jobId: "j1", jobTitle: "Dev" }, { ...S, handoffReviewId: null }, { ...S, handoffReviewId: "bad" }, { ...S, handoffReviewId: undefined }]) {
    assert.equal(JSON.stringify(buildStartBody(s)), JSON.stringify(old(s)));
  }
});

test("start body adds only handoff_review_id", () => {
  const body = buildStartBody({ ...S, handoffReviewId: R, jobId: "j1", jobTitle: "Dev" });
  assert.equal(body.handoff_review_id, R);
  assert.equal(body.job_id, "j1");
  assert.equal(body.job_title, "Dev");
  const keys = Object.keys(body);
  assert.deepEqual(keys.filter((k) => /handoff/.test(k)), ["handoff_review_id"]);
  assert.equal("handoff" in body, false);
  assert.equal("interview_handoff" in body, false);
  assert.equal("handoff_review_id" in buildStartBody({ ...S, handoffReviewId: "bad" }), false);
});

test("newSessionId matches the ai-service session id rule", () => {
  for (let i = 0; i < 20; i += 1) assert.match(newSessionId(), /^web-[A-Za-z0-9_-]{8,124}$/);
  assert.notEqual(newSessionId(), newSessionId());
});

test("useInterviewSession builds the start body through buildStartBody and assigns sid only in begin", () => {
  const s = src("hooks/useInterviewSession.js");
  assert.match(s, /buildStartBody\(S\)/);
  assert.equal((s.match(/sid:/g) || []).length, 2); // begin() and the result run argument
  assert.equal(s.split("\n").length <= 200, true);
});

test("the 7 handoff codes have their own sentence, before the 503 upstream branch", () => {
  const cases = [
    [404, "handoff_review_not_found"],
    [403, "handoff_consent_required"],
    [409, "review_stale"],
    [409, "handoff_job_mismatch"],
    [409, "handoff_retry_mismatch"],
    [503, "handoff_check_unavailable"],
    [422, "invalid_handoff"],
  ];
  for (const [status, code] of cases) {
    const got = describeInterviewError(Object.assign(new Error(code), { status, code, serverMessage: "x" }), "setup.startFailed");
    assert.equal(got.key, `errors.codes.${code}`, code);
    assert.equal(got.prefixKey, "setup.startFailed");
  }
});

test("handoff consent has its own query key under the user's consent prefix", () => {
  const a = studioKeysFor("u1");
  assert.deepEqual(a.handoffConsent(), ["cv-studio", "u1", "consent", "interview_handoff"]);
  assert.deepEqual(a.handoffConsent().slice(0, 3), a.consent());
  assert.notDeepEqual(a.handoffConsent(), studioKeysFor("u2").handoffConsent());
  assert.equal(studioKeysFor(null).handoffConsent()[1], "anonymous");
});

test("handoffNoticeStatus mirrors noticeStatus with its own version", () => {
  assert.equal(INTERVIEW_HANDOFF_NOTICE_VERSION, "handoff-v1");
  assert.equal(handoffNoticeStatus({ notice_version: "handoff-v1" }), "current");
  assert.equal(handoffNoticeStatus({ notice_version: "handoff-v2" }), "outdated");
  assert.equal(handoffNoticeStatus({ notice_version: "v1" }), "outdated");
  assert.equal(handoffNoticeStatus({}), "unknown");
  assert.equal(handoffNoticeStatus(undefined), "unknown");
  assert.equal(handoffNoticeStatus({ notice_version: "handoff-v1" }, { code: "notice_version_outdated" }), "outdated");
});

test("consumeSse calls onResponse before reading the body", async () => {
  const order = [];
  const enc = new TextEncoder();
  // pull() runs only when the reader asks for data, so "pull" marks the first read of the body.
  const stream = new ReadableStream({
    pull(c) {
      order.push("pull");
      c.enqueue(enc.encode('event: token\ndata: {"t":"a"}\n\nevent: done\ndata: {"ok":1}\n\n'));
      c.close();
    },
  }, { highWaterMark: 0 });
  const response = new Response(stream, { headers: { "X-Handoff-Status": "unavailable" } });
  const seen = [];
  const done = await consumeSse(response, (name) => seen.push(name), (r) => order.push(`response:${r.headers.get("x-handoff-status")}`));
  assert.deepEqual(done, { ok: 1 });
  assert.deepEqual(seen, ["token", "done"]);
  assert.deepEqual(order.slice(0, 2), ["response:unavailable", "pull"]);
  await consumeSse(new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode("event: done\ndata: {}\n\n")); c.close(); } })), () => {});
});

test("onResponse is passed from the stream hook through the service to postSse", () => {
  assert.match(src("services/interviewApiClient.js"), /postSse\(url, body, onEvent, signal, onResponse\)/);
  assert.match(src("services/interviewApiClient.js"), /consumeSse\(response, onEvent, onResponse\)/);
  assert.match(src("services/interviewService.js"), /startInterviewStream = \(body, onEvent, signal, onResponse\)/);
  assert.match(src("services/interviewService.js"), /postSse\(aiUrl\("start"\), body, onEvent, signal, onResponse\)/);
  assert.match(src("hooks/useInterviewQuestionStream.js"), /onResponse/);
});

test("studioService handoff consent calls", () => {
  const s = src("services/studioService.js");
  assert.match(s, /HANDOFF_PURPOSE = "interview_handoff"/);
  assert.match(s, /consents\/\$\{HANDOFF_PURPOSE\}/);
  assert.match(s, /getHandoffConsent/);
  assert.match(s, /consent_purpose_unavailable/);
  assert.match(s, /grantHandoffConsent/);
  assert.match(s, /revokeHandoffConsent/);
  const hook = src("hooks/useHandoffConsent.js");
  assert.match(hook, /INTERVIEW_HANDOFF_NOTICE_VERSION/);
  assert.match(hook, /retry: false/);
  assert.match(hook, /studioKeys\.handoffConsent\(\)/);
});

test("flag, hooks and new files", async () => {
  const { buildFlagsFrom, resolveFlags } = await import("../../src/components/cv-studio/cv-studio-flag.js");
  const build = buildFlagsFrom({ VITE_CV_STUDIO_ENABLED: "true", VITE_INTERVIEW_HANDOFF_ENABLED: "true" });
  assert.equal(resolveFlags(build, null).INTERVIEW_HANDOFF_ENABLED, true);
  assert.equal(resolveFlags({ ...build, CV_STUDIO_ENABLED: false }, null).INTERVIEW_HANDOFF_ENABLED, false, "needs the studio flag");
  const files = [
    "utils/interview-handoff/handoff-entry.js",
    "utils/interview-handoff/handoff-setup.js",
    "components/interview/interview-start.js",
    "services/interview-sse.js",
    "hooks/useHandoffConsent.js",
    "hooks/useInterviewHandoff.js",
  ];
  for (const f of files) {
    const s = src(f);
    assert.doesNotMatch(s, /localStorage|sessionStorage|console\./, f);
    assert.ok(s.split("\n").length < 200, f);
  }
  const h = src("hooks/useInterviewHandoff.js");
  assert.match(h, /useStudioCapabilities/);
  assert.match(h, /useStudioConsent/);
  assert.match(h, /useHandoffConsent/);
  assert.match(h, /replace|removeParam/);
});
