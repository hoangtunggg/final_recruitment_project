import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";
import { createJob, deleteJob } from "./support/test-jobs.js";
import { ensureTrack, settleTrackDetection } from "./support/track-detection.js";
import { fakeMicLaunch } from "./support/voice-interview.js";

/**
 * "Luyện phỏng vấn từ kết quả này" against the REAL stack with EVERY agent in MOCK mode (no paid LLM calls).
 *
 * !! Run this ONLY against a mock-agent backend, NEVER against staging or production. !!
 * Skipped unless E2E_CV_STUDIO=1, E2E_CV_STUDIO_JD=1 and E2E_INTERVIEW_HANDOFF=1; refuses non-localhost E2E_API_URL
 * (unless E2E_ALLOW_PAID=1). Stack: CV_STUDIO_ENABLED, CV_STUDIO_JD_ENABLED, INTERVIEW_HANDOFF_ENABLED=true on the
 * backend, INTERVIEW_HANDOFF_NOTICE_VERSION=handoff-v1 on resume-service, RESUME_STUDIO_ENABLED + INTERVIEW_HANDOFF_ENABLED on ai-service.
 *
 *   E2E_CV_STUDIO=1 E2E_CV_STUDIO_JD=1 E2E_INTERVIEW_HANDOFF=1 E2E_API_URL=http://localhost:8088 \
 *     npx playwright test e2e/cv-studio-handoff.spec.js
 *
 * Scenario 10 (the real Start) also needs a healthy voice-service and E2E_HANDOFF_START=1.
 */
const ENABLED = process.env.E2E_CV_STUDIO === "1" && process.env.E2E_CV_STUDIO_JD === "1" && process.env.E2E_INTERVIEW_HANDOFF === "1";
const START = process.env.E2E_HANDOFF_START === "1";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API_URL);
const FIXTURES = new URL("./fixtures/", import.meta.url).pathname;
const PARSE_TIMEOUT = 30_000;
const VI = JSON.parse(readFileSync(new URL("../src/i18n/locales/vi/interview.json", import.meta.url), "utf8"));
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

test.use(fakeMicLaunch("voice-answer.wav"));
test.skip(!ENABLED, "set E2E_CV_STUDIO=1 E2E_CV_STUDIO_JD=1 E2E_INTERVIEW_HANDOFF=1 (mock-agent backend only)");
test.skip(ENABLED && !LOCAL && process.env.E2E_ALLOW_PAID !== "1", "E2E_API_URL must be localhost unless E2E_ALLOW_PAID=1");
test.describe.configure({ mode: "serial" });

async function studioConsent(page) {
  await page.getByTestId("consent-checkbox").check();
  await page.getByTestId("consent-accept").click();
  await expect(page.getByTestId("source-picker")).toBeVisible();
}

async function createDocument(page) {
  await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}cv-vi.pdf`);
  await page.getByTestId("parse-button").click();
  await expect(page.getByTestId("parse-confirmation")).toBeVisible({ timeout: PARSE_TIMEOUT });
  await page.getByTestId("field-basics-full_name").fill("Nguyen Van Mau E2E");
  const language = page.getByTestId("resume-language");
  if ((await language.inputValue()) === "") await language.selectOption("vi");
  await page.getByTestId("confirm-reviewed").check();
  await page.getByTestId("confirm-save").click();
  await expect(page.getByTestId("document-toolbar")).toBeVisible();
}

/** Employer job, seeker with a saved CV reviewed against it, button enabled: returns {page, job, reviewId, url}. */
async function reviewedAgainstJob(browser, request) {
  const employer = await registerUser(request, { role: "employer", name: "E2E Employer" });
  const job = await createJob(request, employer, {
    skills: "Node.js, Docker, Kafka",
    description: "Build backend services with Node.js, Docker and Kafka.",
    requirements: "Node.js\nDocker\nKafka",
    responsibilities: "Build services",
  });
  const seeker = await registerUser(request);
  const page = await (await browser.newContext()).newPage();
  await signInWithToken(page, seeker, `/cv-studio?jobId=${job.id}`);
  await studioConsent(page);
  await createDocument(page);
  await page.getByTestId("review-run").click();
  await expect(page.getByTestId("skill-match-table")).toBeVisible({ timeout: 60_000 });
  return { page, job, employer, seeker };
}

test.describe("handoff", () => {
  let ctx;
  test.afterAll(async ({ request }) => {
    if (ctx) await deleteJob(request, ctx.employer, ctx.job.id);
  });

  test("8. button gating, link with two uuids, separate consent, Continue blocked until decided", async ({ browser, request }) => {
    ctx = await reviewedAgainstJob(browser, request);
    const { page, job } = ctx;
    const button = page.getByTestId("review-interview-handoff");
    await expect(button).toBeEnabled();
    await page.getByTestId("field-basics-headline").fill("Backend engineer (edited)");
    await expect(button).toBeDisabled();
    await expect(page.getByTestId("handoff-reason")).toBeVisible();
    await page.getByTestId("save-button").click();
    await expect(button).toBeDisabled(); // saved, but the review belongs to the previous revision
    await expect(page.getByTestId("handoff-reason")).toBeVisible();
    await page.getByTestId("review-run").click();
    await expect(page.getByTestId("review-stale")).toHaveCount(0, { timeout: 60_000 });
    await expect(button).toBeEnabled();

    await button.click();
    await expect(page).toHaveURL(new RegExp(`/interview\\?jobId=${job.id}&reviewId=${UUID}$`));
    expect(page.url()).not.toMatch(/Kafka|Node/);
    await expect(page.getByTestId("interview-handoff-notice")).toBeVisible();
    await expect(page.getByTestId("handoff-consent-checkbox")).not.toBeChecked();
    await settleTrackDetection(page); // ?jobId= makes setup detect the job's track: wait until the select is settled
    await page.getByTestId("interview-setup-next").click();
    await expect(page.getByTestId("interview-setup-status")).toContainText(VI.handoff.decide);
    await expect(page.getByTestId("interview-setup")).toBeVisible(); // still on setup

    await page.getByTestId("handoff-consent-checkbox").check();
    await page.getByTestId("handoff-consent-accept").click();
    await expect(page.getByTestId("interview-handoff-summary")).toBeVisible();
    await expect(page.getByTestId("interview-handoff-remove")).toBeVisible();
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain("interview_handoff");
    expect(stored).not.toContain("Kafka");
  });

  test("9. removing the review drops reviewId and the interview goes on as usual", async () => {
    test.skip(!ctx, "scenario 8 did not run");
    const { page } = ctx;
    await page.getByTestId("interview-handoff-remove").click();
    await expect(page).not.toHaveURL(/reviewId=/);
    await expect(page.getByTestId("interview-handoff-notice")).toHaveCount(0);
    await ensureTrack(page);
    await page.getByTestId("interview-setup-next").click();
    await expect(page.getByTestId("interview-permission")).toBeVisible({ timeout: 90_000 });
  });

  test("10. Start sends only handoff_review_id; revoking brings the consent step back", async ({ browser, request }) => {
    test.skip(!START, "set E2E_HANDOFF_START=1 (needs a healthy voice-service)");
    const fresh = await reviewedAgainstJob(browser, request);
    const { page } = fresh;
    try {
      await page.getByTestId("review-interview-handoff").click();
      const reviewId = new URL(page.url()).searchParams.get("reviewId");
      await settleTrackDetection(page);
      await page.getByTestId("handoff-consent-checkbox").check();
      await page.getByTestId("handoff-consent-accept").click();
      await expect(page.getByTestId("interview-handoff-summary")).toBeVisible();
      await ensureTrack(page);
      await page.getByTestId("interview-setup-next").click();
      await expect(page.getByTestId("interview-permission")).toBeVisible({ timeout: 90_000 });
      await page.getByTestId("interview-mic-enable").click();
      await expect(page.getByTestId("interview-perm-start")).toBeEnabled({ timeout: 30_000 });
      const started = page.waitForRequest(/interviews\/ai\/start$/);
      await page.getByTestId("interview-perm-start").click();
      const body = (await started).postDataJSON();
      expect(body.handoff_review_id).toBe(reviewId);
      expect(Object.keys(body).filter((k) => /handoff|skills/.test(k))).toEqual(["handoff_review_id"]);
      await page.getByTestId("interview-countdown-skip").click({ timeout: 90_000 }); // question ready: skip the countdown
      await expect(page.getByTestId("interview-msg-ai").first()).toBeVisible();
      await expect(page.getByTestId("interview-handoff-unavailable")).toHaveCount(0);

      const revoked = await request.delete(`${API_URL}/api/resumes/studio/consents/interview_handoff`, { headers: { Authorization: `Bearer ${fresh.seeker.token}` } });
      expect(revoked.ok()).toBe(true);
      await page.goto(new URL(page.url()).pathname + `?jobId=${fresh.job.id}&reviewId=${reviewId}`);
      await expect(page.getByTestId("handoff-consent-checkbox")).toBeVisible();
      await expect(page.getByTestId("handoff-consent-checkbox")).not.toBeChecked();
      await settleTrackDetection(page);
      await page.getByTestId("interview-setup-next").click();
      await expect(page.getByTestId("interview-setup-status")).toContainText(VI.handoff.decide);
    } finally {
      await deleteJob(request, fresh.employer, fresh.job.id);
    }
  });
});
