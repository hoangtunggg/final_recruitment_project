import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path) => readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");
const lines = (path) => read(path).split("\n").length - (read(path).endsWith("\n") ? 1 : 0);

const TOUCHED = [
  "components/cv-studio/InterviewHandoffButton.jsx", "components/cv-studio/InterviewHandoffConsent.jsx",
  "components/interview/InterviewHandoffNotice.jsx", "components/interview/InterviewHandoffStartLine.jsx",
  "components/cv-studio/ReviewPanel.jsx", "components/cv-studio/ConsentPanel.jsx", "pages/cv-studio/StudioDocumentPage.jsx",
  "pages/cv-studio/StudioHomePage.jsx", "pages/interview/InterviewPage.jsx", "components/interview/InterviewSetupScreen.jsx",
  "hooks/useInterviewSetup.js", "hooks/useInterviewSession.js", "hooks/useHandoffStartNotice.js",
];

test("consent: own checkbox, never pre-ticked, accept disabled until ticked", () => {
  const src = read("components/cv-studio/InterviewHandoffConsent.jsx");
  assert.match(src, /useState\(false\)/);
  assert.doesNotMatch(src, /defaultChecked/);
  assert.match(src, /data-testid="handoff-consent-checkbox"/);
  assert.match(src, /data-testid="handoff-consent-accept"/);
  assert.match(src, /disabled=\{!agreed/);
  assert.match(src, /handoffNoticeStatus\(/);
});

test("button: a plain Link to entry.to, nothing started, no router state", () => {
  const src = read("components/cv-studio/InterviewHandoffButton.jsx");
  assert.match(src, /as=\{Link\}/);
  assert.match(src, /to=\{entry\.to\}/);
  assert.match(src, /data-testid="review-interview-handoff"/);
  assert.match(src, /data-testid="handoff-reason"/);
  assert.doesNotMatch(src, /navigate\(|state=|studioService|fetch\(/);
  assert.match(read("components/cv-studio/ReviewPanel.jsx"), /<InterviewHandoffButton entry=\{handoff\}/);
});

test("StudioDocumentPage computes the entry from the flag and the review", () => {
  const src = read("pages/cv-studio/StudioDocumentPage.jsx");
  assert.match(src, /handoffEntry\(/);
  assert.match(src, /INTERVIEW_HANDOFF_ENABLED/);
  assert.match(src, /handoff=\{handoff\}/);
});

test("CV Studio consent status lists the handoff consent only when granted, with revoke", () => {
  const panel = read("components/cv-studio/ConsentPanel.jsx");
  assert.match(panel, /consent\.handoffGranted/);
  assert.match(panel, /consent\.handoffRevoke/);
  assert.match(panel, /handoff-consent-revoke/);
  const home = read("pages/cv-studio/StudioHomePage.jsx");
  assert.match(home, /useHandoffConsent\(/);
  assert.match(home, /INTERVIEW_HANDOFF_ENABLED/);
});

test("InterviewPage: parseHandoffParams, replace-only param removal, flag guards the review id", () => {
  const src = read("pages/interview/InterviewPage.jsx");
  assert.match(src, /parseHandoffParams\(/);
  assert.match(src, /replace: true/);
  assert.match(src, /handoffReviewIdFor\(\{ flag: INTERVIEW_HANDOFF_ENABLED, reviewId: parseHandoffParams/);
  assert.match(src, /useInterviewHandoff\(/);
  assert.match(src, /jobId: searchParams\.get\("jobId"\)/); // unchanged for the core flow
  assert.match(src, /InterviewHandoffStartLine/);
});

test("setup: blocks Continue (decide / jobFailed), passes handoffReviewId, never auto-starts", () => {
  const src = read("hooks/useInterviewSetup.js");
  assert.match(src, /handoff\?\.blocking/);
  assert.match(src, /handoff\.decide/);
  assert.match(src, /handoff\.jobFailed/);
  assert.match(src, /handoffReviewId: handoff\?\.reviewId/);
  const screen = read("components/interview/InterviewSetupScreen.jsx");
  assert.match(screen, /<InterviewHandoffNotice/);
  const notice = read("components/interview/InterviewHandoffNotice.jsx");
  assert.match(notice, /data-testid="interview-handoff-notice"/);
  assert.match(notice, /data-testid="interview-handoff-remove"/);
  assert.doesNotMatch(notice, /submit\(\)|startInterview|begin\(/);
});

test("session: sid is assigned only in begin, start body via buildStartBody, header and error wiring", () => {
  const src = read("hooks/useInterviewSession.js");
  assert.equal([...src.matchAll(/sid:\s*newSessionId\(\)/g)].length, 1);
  assert.equal([...src.matchAll(/\bsid\s*=[^=]/g)].length, 0);
  assert.match(src, /buildStartBody\(S\)/);
  assert.match(src, /withHandoff\(describeInterviewError\(error, "setup\.startFailed"\), error\)/);
  assert.match(src, /startRequestOptions\(body, handoffNotice\.set\)/);
  const hook = read("hooks/useHandoffStartNotice.js");
  assert.match(hook, /startNoticeVisible\(/);
  const line = read("components/interview/InterviewHandoffStartLine.jsx");
  assert.match(line, /role="status"/);
  assert.match(line, /data-testid="interview-handoff-unavailable"/);
});

test("no router state, storage or console in the new code", () => {
  for (const file of TOUCHED.filter((f) => /Handoff/.test(f))) {
    assert.doesNotMatch(read(file), /navigate\([^)]*\{\s*state|localStorage|sessionStorage|console\./, file);
  }
});

test("every touched file stays under 200 lines (useInterviewSession included)", () => {
  for (const file of TOUCHED) assert.ok(lines(file) <= 200, `${file}: ${lines(file)} lines`);
});

test("flag off: env example, production Dockerfile and playwright config carry the variable", () => {
  const root = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  assert.match(root(".env.example"), /^VITE_INTERVIEW_HANDOFF_ENABLED=false$/m);
  const docker = root("Dockerfile.production");
  assert.match(docker, /ARG VITE_INTERVIEW_HANDOFF_ENABLED=false/);
  assert.match(docker, /ENV VITE_INTERVIEW_HANDOFF_ENABLED=\$\{VITE_INTERVIEW_HANDOFF_ENABLED\}/);
  assert.match(root("playwright.config.js"), /VITE_INTERVIEW_HANDOFF_ENABLED: process\.env\.E2E_INTERVIEW_HANDOFF === "1"/);
  assert.match(root("e2e/cv-studio-handoff.spec.js"), /E2E_HANDOFF_START/);
});

test("core interview without reviewId: the setup hook only gains an optional handoff and the old status paths remain", () => {
  const src = read("hooks/useInterviewSetup.js");
  assert.match(src, /handoff\?\./); // every use is optional-chained: no handoff object = old behaviour
  assert.doesNotMatch(src, /handoff\.(blocking|state|reviewId)/);
  assert.match(src, /setup\.pickTrack/);
});

test("a failed withdraw shows an error (setup summary and CV Studio home)", () => {
  const notice = read("components/interview/InterviewHandoffNotice.jsx");
  assert.match(notice, /handoff\.revokeError &&/);
  assert.match(notice, /data-testid="interview-handoff-revoke-error"/);
  assert.match(notice, /t\("handoff\.revokeFailed"\)/);
  assert.match(read("pages/cv-studio/StudioHomePage.jsx"), /<StudioError error=\{handoffConsent\.revokeError\}/);
  assert.match(read("hooks/useInterviewHandoff.js"), /revokeError: handoff\.revokeError/);
  assert.match(read("hooks/useHandoffConsent.js"), /revokeError: revoke\.error/);
});

test("404 handoff_review_not_found links to CV Studio", async () => {
  const { startErrorStudioLink } = await import("../../src/utils/interview-handoff/handoff-wiring.js");
  assert.equal(startErrorStudioLink({ code: "handoff_review_not_found", action: "remove" }), true);
  assert.equal(startErrorStudioLink({ code: "review_stale", action: "review_again" }), true);
  assert.equal(startErrorStudioLink({ code: "handoff_job_mismatch", action: "remove" }), false);
  assert.equal(startErrorStudioLink(null), false);
  assert.match(read("components/interview/InterviewHandoffNotice.jsx"), /startErrorStudioLink\(error\)/);
});
