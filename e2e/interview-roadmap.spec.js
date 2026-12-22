import { expect, test } from "@playwright/test";
import { API_URL } from "./support/test-users.js";

/**
 * Roadmap page (/interview/roadmap, spec 016 US6) against the LIVE site and API, read-only: nothing is created.
 * Needs a candidate that already has finished interviews with a roadmap (the seeded demo candidate does):
 *   E2E_CANDIDATE_EMAIL=... E2E_CANDIDATE_PASSWORD=... npx playwright test e2e/interview-roadmap.spec.js
 * Optional E2E_WEB_URL (default https://hireready.tuannm.app; use http://localhost:5173 to test a local build).
 *
 * The expected page is derived from the same history API the page reads, so the test holds for any account state:
 * the newest report with a roadmap decides the map (full track from report.track_topics, else the partial fallback),
 * the numbered path (technical items only) and the separate presentation card.
 */
const WEB_URL = process.env.E2E_WEB_URL || "https://hireready.tuannm.app";
const EMAIL = process.env.E2E_CANDIDATE_EMAIL;
const PASSWORD = process.env.E2E_CANDIDATE_PASSWORD;
const MAX_DETAILS = 8; // per-track cap, same as learning-roadmap-view.js

test.skip(!EMAIL || !PASSWORD, "set E2E_CANDIDATE_EMAIL / E2E_CANDIDATE_PASSWORD");

async function login(request) {
  const response = await request.post(`${API_URL}/api/auth/login`, { data: { email: EMAIL, password: PASSWORD } });
  expect(response.ok(), `login ${response.status()}`).toBeTruthy();
  const data = (await response.json()).data;
  return data.token || data.accessToken || data.access_token;
}

/**
 * The roadmap report the page shows by default: newest finished session whose report has a roadmap, among the newest
 * MAX_DETAILS finished sessions of each track (the page opens sessions per track and defaults to the newest roadmap).
 */
async function currentRoadmap(request, token) {
  const headers = { Authorization: `Bearer ${token}` };
  const get = async (path) => {
    const response = await request.get(`${API_URL}/api/interviews/history${path}`, { headers });
    expect(response.ok(), `history${path} ${response.status()}`).toBeTruthy();
    return (await response.json()).data;
  };
  const perTrack = new Map();
  const finished = (await get("")).filter((item) => {
    if (!item.has_report) return false;
    perTrack.set(item.track, (perTrack.get(item.track) || 0) + 1);
    return perTrack.get(item.track) <= MAX_DETAILS;
  });
  for (const item of finished) {
    const detail = await get(`/${encodeURIComponent(item.session_id)}`);
    const report = detail.report || {};
    if (report.roadmap_stages?.length || report.study_plan?.length) return report;
  }
  return null;
}

test("roadmap page: whole-track map, improvement plan path and presentation card match the saved report", async ({
  page,
  request,
}) => {
  const token = await login(request);
  const report = await currentRoadmap(request, token);
  test.skip(!report, "this account has no roadmap yet");

  const items = report.roadmap_stages?.length ? report.roadmap_stages.flatMap((s) => s.items || []) : report.study_plan;
  const technical = items.filter((item) => item.kind !== "presentation");
  const presentation = items.filter((item) => item.kind === "presentation");

  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(WEB_URL);
  await page.evaluate((jwt) => localStorage.setItem("token", jwt), token);
  await page.goto(`${WEB_URL}/interview/roadmap`);

  // Whole-track map
  const map = page.getByTestId("interview-roadmap-track-map");
  await expect(map).toBeVisible({ timeout: 30_000 });
  const chips = map.getByTestId("interview-roadmap-track-topic");
  if (report.track_topics?.length) {
    await expect(chips).toHaveCount(report.track_topics.length);
    for (const topic of report.track_topics) await expect(map).toContainText(topic.title);
    await expect(map).not.toContainText(/chỉ hiện các topic đã gặp|only topics already met/);
  } else {
    expect(await chips.count()).toBeGreaterThan(0);
    await expect(map).toContainText(/chỉ hiện các topic đã gặp|only topics already met/);
  }
  // "not interviewed" chips never carry the CV-shaky mark (BRU-19)
  for (const chip of await map.locator('[data-status="untested"]').all()) {
    await expect(chip).not.toContainText(/CV có, chưa vững|On your CV, still shaky/);
  }

  // Improvement plan: only technical items are numbered checkpoints
  await expect(page.getByTestId("interview-roadmap-plan-title")).toBeVisible();
  await expect(page.getByTestId("interview-roadmap-checkpoint")).toHaveCount(technical.length);
  const path = page.getByTestId("interview-roadmap-path");
  if (technical.length) {
    for (const item of presentation) await expect(path).not.toContainText(item.topic);
  }

  // Presentation card, opened in the detail panel
  const card = page.getByTestId("interview-roadmap-presentation");
  if (presentation.length) {
    await expect(card).toBeVisible();
    await card.getByRole("button").first().click();
    const detail = page.getByTestId("interview-roadmap-detail");
    await expect(detail).toContainText(presentation[0].topic);
    await expect(detail).toContainText(/Kỹ năng trình bày|Presentation skills/);
  } else {
    await expect(card).toHaveCount(0);
  }

  // Clicking a numbered checkpoint opens it
  if (technical.length) {
    await page.getByTestId("interview-roadmap-checkpoint").first().click();
    await expect(page.getByTestId("interview-roadmap-detail")).toContainText(/Checkpoint 1\//);
  }
  await page.screenshot({ path: "test-results/interview-roadmap-live.png", fullPage: true });
  expect(errors).toEqual([]);
});
