/**
 * Voice-only interview helpers for E2E. Chromium gets a fake microphone that loops a WAV from e2e/fixtures (made from
 * the app's own TTS), so answers go through the real record -> STT -> next-turn path.
 *
 *   test.use(fakeMicLaunch("voice-answer.wav"));   // top level of a spec file (launch options force a new worker)
 *   await startVoiceInterview(page);               // setup -> device check -> first question fully read out
 *   await recordAnswer(page);                      // mic turns on by itself, let the fake mic play, press to send
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "@playwright/test";

const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const LLM_TIMEOUT = 90_000;

export const fakeMicLaunch = (wav) => ({
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${path.join(FIXTURES, wav)}`,
    ],
  },
  permissions: ["microphone"],
});

/** Setup (already filled) -> device check -> question prepared, countdown skipped -> first question shown, mic usable. */
export async function startVoiceInterview(page) {
  await page.getByTestId("interview-setup-next").click();
  await expect(page.getByTestId("interview-permission")).toBeVisible({ timeout: LLM_TIMEOUT });
  await page.getByTestId("interview-mic-enable").click();
  await expect(page.getByTestId("interview-perm-start")).toBeEnabled({ timeout: 30_000 });
  await page.getByTestId("interview-perm-start").click();
  await page.getByTestId("interview-countdown-skip").click({ timeout: LLM_TIMEOUT }); // question ready: skip the 15 s
  await expect(page.getByTestId("interview-msg-ai").first()).toBeVisible({ timeout: LLM_TIMEOUT });
  await expect(page.getByTestId("interview-chat")).toHaveAttribute("aria-busy", "false", { timeout: LLM_TIMEOUT });
  await expect(page.getByTestId("interview-mic-button")).toBeEnabled({ timeout: LLM_TIMEOUT });
}

/**
 * One spoken answer. The mic turns on by itself once the question has been read (useInterviewAutoTurn); if it did not
 * (e.g. the question audio could not play), it is pressed by hand. The fake mic loops the fixture without a 5 s
 * silence, so the answer is sent by pressing the red button after ~1.5 loops.
 */
export async function recordAnswer(page, seconds = 6) {
  const mic = page.getByTestId("interview-mic-button");
  const auto = await expect(mic)
    .toHaveAttribute("data-state", "recording", { timeout: 20_000 })
    .then(() => true, () => false);
  if (!auto) await mic.click();
  await expect(mic).toHaveAttribute("data-state", "recording");
  await page.waitForTimeout(seconds * 1000);
  await mic.click();
}
