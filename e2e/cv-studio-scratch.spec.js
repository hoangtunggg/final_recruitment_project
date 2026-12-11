import { expect, test } from "@playwright/test";
import { countAiCalls, recordAiPosts, save } from "./support/cv-studio-p13.js";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";

/**
 * CV Studio phase 13: a new CV from scratch and "Kiểm tra mục này" (no score).
 *
 * !! Run this ONLY against the LOCAL mock-agent stack, NEVER against staging or production. !!
 *   E2E_CV_STUDIO=1 E2E_CV_STUDIO_P13=1 E2E_API_URL=http://localhost:8088 npx playwright test e2e/cv-studio-scratch.spec.js
 * Mock stack: backend CV_STUDIO_ENABLED and CV_STUDIO_SECTION_REVIEW_ENABLED = true, resume-service migrated, ai-service
 * RESUME_STUDIO_ENABLED = true with every agent mock (capabilities features.section_review = true). Scenario 11 also runs
 * with the P13 flag off. Scenario 12 needs E2E_CV_STUDIO_P13=1. Selectors are test ids, not copy.
 */
const ENABLED = process.env.E2E_CV_STUDIO === "1";
const P13 = process.env.E2E_CV_STUDIO_P13 === "1";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API_URL);

test.skip(!ENABLED, "set E2E_CV_STUDIO=1 (local mock-agent backend only)");
test.skip(ENABLED && !LOCAL && process.env.E2E_ALLOW_PAID !== "1", "E2E_API_URL must be localhost unless E2E_ALLOW_PAID=1");
test.describe.configure({ mode: "serial" });

let user = null;
let docPath = null;

async function open(page) {
  await signInWithToken(page, user, docPath ?? "/cv-studio");
}

test("11. new CV without AI: consent, create, guide, type, save, print, reload", async ({ page, request }) => {
  user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  const posts = recordAiPosts(page);
  await expect(page.getByTestId("new-cv-card")).toHaveCount(0); // never before the consent
  await page.getByTestId("consent-checkbox").check();
  await page.getByTestId("consent-accept").click();
  await expect(page.getByTestId("new-cv-card")).toBeVisible();
  await page.getByTestId("new-cv-language-vi").check();
  await page.getByTestId("new-cv-title").fill("CV thử nghiệm");
  await page.getByTestId("new-cv-create").click();
  await expect(page).toHaveURL(/\/cv-studio\/[0-9a-f-]{36}/);
  docPath = new URL(page.url()).pathname;
  await expect(page.getByTestId("new-cv-guide")).toHaveAttribute("open", "");
  await expect(page.getByTestId("save-state")).toContainText(/bản 1|version 1/);
  await page.getByTestId("field-basics-full_name").fill("Nguyen Van Mau E2E");
  await save(page);
  await expect(page.getByTestId("save-state")).toContainText(/bản 2|version 2/);
  await page.getByTestId("open-print").click();
  await expect(page.getByTestId("print-view")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("field-basics-full_name")).toHaveValue("Nguyen Van Mau E2E");
  expect(posts, "creating and typing a CV never calls the AI routes").toHaveLength(0);
  if (!P13) {
    await expect(page.getByTestId("section-review-button")).toHaveCount(0);
  }
});

test.describe("with section review", () => {
  test.skip(!P13, "set E2E_CV_STUDIO_P13=1 (mock stack with the flag on)");

  test("12. section review: saved version only, one POST, no score, no automatic call", async ({ page }) => {
    await open(page);
    const posts = recordAiPosts(page);
    const calls = countAiCalls(page);
    const button = page.locator('[data-testid="section-review-button"][data-section="skills"]');
    await page.getByTestId("field-basics-headline").fill("Lập trình viên");
    await expect(button).toBeDisabled(); // unsaved: only the saved version is checked
    await expect(button).toHaveAccessibleDescription(/Lưu CV|Save the CV/);
    await save(page);
    await expect(button).toBeEnabled();
    await button.click();
    await expect(page.getByTestId("section-review-result").first()).toBeVisible();
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].body).scope).toEqual({ section: "skills", item_id: null });
    await expect(page.getByTestId("fit-score")).toHaveCount(0);
    await expect(page.getByTestId("review-panel").getByTestId("issue-card")).toHaveCount(0); // the whole-CV review is untouched
    // Nothing runs by itself: view change, tab focus / visibility, typing and saving add no review request.
    const baseline = calls.length;
    await page.getByTestId("open-print").click();
    await expect(page.getByTestId("print-view")).toBeVisible();
    await page.getByTestId("print-view").getByRole("button").first().click(); // back to the editor
    await page.evaluate(() => {
      window.dispatchEvent(new Event("blur"));
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByTestId("field-basics-headline").fill("Kỹ sư phần mềm");
    await save(page);
    await page.getByTestId("field-basics-headline").fill("Kỹ sư phần mềm backend");
    await save(page);
    await expect(button).toBeEnabled();
    expect(calls, "tab change, typing and save never call review").toHaveLength(baseline);
    expect(posts).toHaveLength(1);
  });

});
