import { expect, test } from "@playwright/test";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";
import { deleteJob } from "./support/test-jobs.js";
import { settleTrackDetection } from "./support/track-detection.js";
import { fakeMicLaunch, recordAnswer, startVoiceInterview } from "./support/voice-interview.js";

test.use(fakeMicLaunch("voice-answer.wav"));

/**
 * AI interview page against the LIVE backend (real LLM, real voice-service health; nothing is mocked).
 * Run:  npx playwright test e2e/interview.spec.js
 *
 * Data: one employer posts a "Python Backend Developer" job, candidates open /interview?jobId=<id>.
 * Voice only (no typing): Chromium gets a fake microphone that plays e2e/fixtures/voice-answer.wav (a Vietnamese answer
 * made with the app's own TTS), so answers go through the real record -> STT -> next-turn path.
 * The "stop the interview" case lives in interview-voice-stop.spec.js (a different fake-mic file).
 * Selectors use test ids so the tests do not depend on the copy language, except the language-switch test.
 */
const JOB = {
  title: "Python Backend Developer",
  company: "E2E Test Company",
  location: "Ho Chi Minh City",
  description:
    "Build and maintain REST APIs with Django and FastAPI, design PostgreSQL schemas and work with Redis caching.",
  requirements: "2+ years of Python, SQL and Docker; experience with automated testing.",
  type: "Full-time",
  experience: "Mid Level",
};

const LLM_TIMEOUT = 90_000; // a streamed question or a report from the real model

let jobId;
let employer;

test.beforeAll(async ({ request }) => {
  employer = await registerUser(request, { role: "employer", name: "E2E Employer" });
  const response = await request.post(`${API_URL}/api/jobs`, {
    headers: { Authorization: `Bearer ${employer.token}` },
    data: JOB,
  });
  expect(response.ok(), `create job failed: ${response.status()} ${await response.text()}`).toBe(true);
  jobId = (await response.json()).data.id;
  expect(jobId).toBeTruthy();
});

// Keep the shared staging DB clean: the job is only needed while this file runs.
test.afterAll(async ({ request }) => {
  if (jobId) await deleteJob(request, employer, jobId);
});

/** Registers a candidate and opens /interview?jobId=<job>. */
async function openInterviewAsCandidate(page, request) {
  const candidate = await registerUser(request, { name: "E2E Candidate" });
  await signInWithToken(page, candidate, `/interview?jobId=${jobId}`);
  await expect(page.getByTestId("interview-setup")).toBeVisible();
  await settleTrackDetection(page);
  return candidate;
}

test.describe("AI interview page", () => {
  test("setup shows the job, prefilled JD, detected track and quota; EN toggle re-labels the form", async ({
    page,
    request,
  }) => {
    await openInterviewAsCandidate(page, request);

    // Job from ?jobId: title shown, JD prefilled with title + description + requirements, track detected from it.
    await expect(page.getByTestId("interview-job-title")).toHaveText(JOB.title);
    const jd = page.getByTestId("interview-jd");
    await expect(jd).toHaveValue(new RegExp(JOB.title));
    await expect(jd).toHaveValue(/Django and FastAPI/);
    await expect(jd).toHaveValue(/2\+ years of Python/);
    await expect(page.getByTestId("interview-track")).toHaveValue("python_backend");

    // Quota of a fresh account: "<remaining>/<limit>" with nothing used yet.
    const quota = page.getByTestId("interview-quota");
    await expect(quota).toBeVisible();
    await expect(quota).toContainText(/(\d+)\/\1/);
    await expect(quota).toContainText("Hôm nay bạn còn");

    // Default language is Vietnamese; switching to EN changes the labels (and keeps what was typed).
    await expect(page.getByRole("heading", { name: "Thiết lập buổi phỏng vấn" })).toBeVisible();
    await page.getByTestId("lang-en").filter({ visible: true }).click();
    await expect(page.getByRole("heading", { name: "Set up your interview" })).toBeVisible();
    await expect(page.getByLabel("Role", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Level", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Job description", { exact: true })).toHaveValue(/Python Backend Developer/);
    await expect(page.getByTestId("interview-setup-next")).toHaveText("Continue");
    await expect(quota).toContainText("practice interviews left today");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByTestId("interview-track").locator("option:checked")).toHaveText("Python Backend");

    await page.getByTestId("lang-vi").filter({ visible: true }).click();
    await expect(page.getByRole("heading", { name: "Thiết lập buổi phỏng vấn" })).toBeVisible();
  });

  test("device check: Start stays off until the microphone is allowed and the voice connection is ready", async ({
    page,
    request,
  }) => {
    await openInterviewAsCandidate(page, request);
    await page.getByTestId("interview-jd").fill(""); // no JD -> no LLM call just to reach this screen
    await page.getByTestId("interview-setup-next").click();

    await expect(page.getByTestId("interview-permission")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("interview-perm-start")).toBeDisabled();
    await expect(page.getByTestId("interview-service-text")).toHaveText("Sẵn sàng.", { timeout: 30_000 });
    await page.getByTestId("interview-mic-enable").click();
    await expect(page.getByTestId("interview-mic-level")).toBeVisible();
    await expect(page.getByTestId("interview-perm-start")).toBeEnabled();
    await expect(page.getByTestId("interview-perm-hint")).toHaveCount(0);
  });

  test("candidate answers one question by voice, then ends the interview and sees the report", async ({
    page,
    request,
  }) => {
    test.setTimeout(360_000);
    const candidate = await openInterviewAsCandidate(page, request);
    await startVoiceInterview(page);

    // The first question rendered large, with the topic counter and a running countdown; no typing box anywhere.
    const questions = page.getByTestId("interview-msg-ai");
    expect((await questions.first().innerText()).length).toBeGreaterThan(20);
    await expect(page.getByTestId("interview-progress-count")).toContainText("1/");
    await expect(page.getByTestId("interview-timer")).toHaveText(/^\d\d:\d\d$/);
    await expect(page.locator("textarea")).toHaveCount(0);

    // One spoken answer -> its transcript as the candidate's bubble -> the next question from the AI.
    await recordAnswer(page);
    await expect(page.getByTestId("interview-earlier")).toBeVisible({ timeout: LLM_TIMEOUT }); // first Q/A folded away
    const mine = page.getByTestId("interview-msg-me");
    await expect(mine).toHaveCount(1);
    expect((await mine.first().textContent()).length).toBeGreaterThan(15); // speaker label + the STT transcript
    await expect(mine.first()).not.toContainText("Đang chuyển giọng nói");
    await expect(page.getByTestId("interview-chat")).toHaveAttribute("aria-busy", "false", { timeout: LLM_TIMEOUT });
    expect((await questions.first().innerText()).length).toBeGreaterThan(20);

    // The session counted against today's quota.
    const quotaResponse = await request.get(`${API_URL}/api/interviews/quota`, {
      headers: { Authorization: `Bearer ${candidate.token}` },
    });
    expect((await quotaResponse.json()).data.used).toBe(1);

    // Hard stop with confirmation -> result screen -> report from /finalize; the per-question review opens on demand.
    await page.getByTestId("interview-end").click();
    await expect(page.getByTestId("interview-confirm")).toBeVisible();
    await page.getByTestId("interview-confirm-ok").click();
    await expect(page.getByTestId("interview-result")).toBeVisible();
    await expect(page.getByTestId("interview-report")).toBeVisible({ timeout: 120_000 });
    await expect(page.getByTestId("interview-score")).toContainText("/10");
    await expect(page.getByTestId("interview-result-status")).toContainText("1");
    // Summary first: the score bars are on screen, the per-question review is folded and opens on demand.
    await expect(page.getByTestId("interview-report-scores")).toBeVisible();
    const turnDetails = page.getByTestId("interview-turn-details");
    await expect(turnDetails).not.toHaveAttribute("open", "");
    await turnDetails.locator("summary").click();
    await expect(turnDetails).toHaveAttribute("open", "");
  });

  test("a sidebar link during the interview asks before leaving", async ({ page, request }) => {
    test.setTimeout(240_000);
    await openInterviewAsCandidate(page, request);
    await startVoiceInterview(page);
    // A candidate runs the interview inside the dashboard's sidebar frame (no public Navbar there).
    await expect(page.getByTestId("navbar")).toHaveCount(0);
    await page.getByTestId("sidebar-roadmap-link").click();
    await expect(page.getByTestId("interview-confirm")).toBeVisible();
    await page.getByTestId("interview-confirm-cancel").click();
    await expect(page.getByTestId("interview-question")).toBeVisible();
  });

  test("an employer sees a friendly 'candidates only' page instead of the interview", async ({ page }) => {
    await signInWithToken(page, employer, "/interview");
    await expect(page.getByRole("heading", { name: "Tính năng dành cho ứng viên" })).toBeVisible();
    await expect(page.getByTestId("interview-setup")).toHaveCount(0);
  });
});
