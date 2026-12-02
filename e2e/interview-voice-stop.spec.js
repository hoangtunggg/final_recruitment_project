import { expect, test } from "@playwright/test";
import { registerUser, signInWithToken } from "./support/test-users.js";
import { fakeMicLaunch, recordAnswer, startVoiceInterview } from "./support/voice-interview.js";

/**
 * Saying "Dừng phỏng vấn" (fake mic plays e2e/fixtures/voice-stop.wav) asks to confirm and ends the session with no
 * feedback when nothing was answered. Live backend, like interview.spec.js.
 */
test.use(fakeMicLaunch("voice-stop.wav"));

test("saying 'stop the interview' asks to confirm and ends with no feedback when nothing was answered", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  const candidate = await registerUser(request, { name: "E2E Candidate" });
  await signInWithToken(page, candidate, "/interview");
  await expect(page.getByTestId("interview-setup")).toBeVisible();
  await page.getByTestId("interview-track").selectOption("python_backend");
  await startVoiceInterview(page);

  await recordAnswer(page, 3);
  await expect(page.getByTestId("interview-confirm")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("interview-confirm-ok").click();

  await expect(page.getByTestId("interview-result")).toBeVisible();
  await expect(page.getByTestId("interview-result-status")).toContainText("chưa có đánh giá");
  await expect(page.getByTestId("interview-report")).toHaveCount(0);
  // "Buổi mới" resets to the setup screen without a reload.
  await page.getByTestId("interview-restart").click();
  await expect(page.getByTestId("interview-setup")).toBeVisible();
});
