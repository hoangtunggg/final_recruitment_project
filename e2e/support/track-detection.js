import { expect } from "@playwright/test";

const LLM_TIMEOUT = 90_000; // the job's track is detected by ai-service

/**
 * `/interview?jobId=` detects the job's track (ai-service). Wait for it; when it was unsure it opens a modal popup that
 * would make the page inert, so accept the Python track there. A sure answer just locks the select.
 */
export async function settleTrackDetection(page) {
  await expect(page.getByTestId("interview-job-title")).toBeVisible();
  await expect(page.getByTestId("interview-track-detecting")).toHaveCount(0, { timeout: LLM_TIMEOUT });
  const popup = page.getByTestId("interview-track-dialog");
  const opened = await popup.waitFor({ state: "visible", timeout: 2_000 }).then(
    () => true,
    () => false
  );
  if (opened) {
    await page.getByTestId("interview-track-dialog-select").selectOption("python_backend");
    await page.getByTestId("interview-track-dialog-ok").click();
    await expect(popup).toBeHidden();
  }
}

/** After settleTrackDetection: pick `track` only when the select is still free (a sure detection locks it). */
export async function ensureTrack(page, track = "nodejs_backend") {
  const select = page.getByTestId("interview-track");
  if (await select.isEnabled()) await select.selectOption(track);
}
