import { expect, test } from "@playwright/test";
import { countAiCalls, recordAiPosts, save } from "./support/cv-studio-p13.js";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";

/**
 * CV Studio phase 13: a new CV from scratch, "Kiểm tra mục này" (no score) and "Gợi ý cách viết" (fixed hints, no text written).
 *
 * !! Run this ONLY against the LOCAL mock-agent stack, NEVER against staging or production. !!
 *   E2E_CV_STUDIO=1 E2E_CV_STUDIO_P13=1 E2E_API_URL=http://localhost:8088 npx playwright test e2e/cv-studio-scratch.spec.js
 * Mock stack: backend CV_STUDIO_ENABLED, CV_STUDIO_SECTION_REVIEW_ENABLED and CV_STUDIO_HINTS_ENABLED = true, resume-service
 * migrated, ai-service RESUME_STUDIO_ENABLED = true with every agent mock (capabilities features.section_review and
 * features.hints = true). E2E_CV_STUDIO_P13=1 sets VITE_CV_STUDIO_SECTION_REVIEW_ENABLED and VITE_CV_STUDIO_HINTS_ENABLED.
 * Scenario 11 also runs with the P13 flags off. Scenarios 12-14 need E2E_CV_STUDIO_P13=1. Selectors are test ids, not copy.
 */
const ENABLED = process.env.E2E_CV_STUDIO === "1";
const P13 = process.env.E2E_CV_STUDIO_P13 === "1";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API_URL);

test.skip(!ENABLED, "set E2E_CV_STUDIO=1 (local mock-agent backend only)");
test.skip(ENABLED && !LOCAL && process.env.E2E_ALLOW_PAID !== "1", "E2E_API_URL must be localhost unless E2E_ALLOW_PAID=1");
test.describe.configure({ mode: "serial" });

const WEAK = "Tôi tham gia phát triển API";
const NOUN = "Dự án quản lý kho cho công ty";
const LONG = `Xây dựng API thanh toán ${"dịch vụ ".repeat(40)}`.trim();
const GOOD = "Xây dựng API thanh toán phục vụ 2.000 người dùng";
const SUMMARY = "Chăm chỉ, thích làm việc nhóm và học hỏi.";

/** data-code of every hint under a bullet row / the summary, in page order. */
const codesOf = (scope) => scope.locator("li[data-code]").evaluateAll((els) => els.map((el) => el.dataset.code));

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
    await expect(page.getByTestId("hints-button")).toHaveCount(0);
  }
});

test.describe("with section review and hints", () => {
  test.skip(!P13, "set E2E_CV_STUDIO_P13=1 (mock stack with both flags on)");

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
    await expect(page.getByTestId("review-status")).toHaveCount(0);
    await expect(page.getByTestId("review-panel").getByTestId("issue-card")).toHaveCount(0); // the whole-CV review is untouched
    // Nothing runs by itself: view change, tab focus / visibility, typing and saving add no review or hints request.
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
    expect(calls, "tab change, typing and save never call review or hints").toHaveLength(baseline);
    expect(posts).toHaveLength(1);
  });


  test("13. bullet hints: one POST {revision}, codes under the right bullets, no buttons, stale after an edit, vi and en", async ({ page }) => {
    await open(page);
    const calls = countAiCalls(page);
    await page.getByTestId("add-experience").click();
    const item = page.getByTestId("item-experience").last();
    for (const text of [WEAK, NOUN, LONG, GOOD]) {
      await item.getByTestId("add-bullet").click();
      await item.getByTestId("bullet-row").last().locator("textarea").fill(text);
    }
    const button = page.getByTestId("hints-button");
    const rows = item.getByTestId("bullet-row");
    await expect(button).toBeDisabled(); // unsaved: only the saved version is checked
    await save(page);
    await expect(button).toBeEnabled();
    expect(calls, "saving never asks for hints").toHaveLength(0);
    const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/hints"));
    await button.click();
    expect(Object.keys((await sent).postDataJSON())).toEqual(["revision"]);
    await expect(rows.first().locator("ul li[data-code]").first()).toBeVisible();
    expect(await codesOf(rows.nth(0))).toEqual(["bullet_first_person", "bullet_weak_verb"]);
    expect(await codesOf(rows.nth(1))).toEqual(["bullet_no_action_verb"]);
    expect(await codesOf(rows.nth(2))).toEqual(["bullet_too_long"]);
    expect(await codesOf(rows.nth(3))).toEqual([]);
    await expect(rows.nth(3).locator("ul")).toHaveCount(0);
    // the textarea is linked to its hints; a hint list is text only
    await expect(rows.nth(0).locator("textarea")).toHaveAttribute("aria-describedby", /^hints-/);
    await expect(page.locator('[data-testid="bullet-hints"] button, [data-testid="item-hints"] button, [data-testid="summary-hints"] button')).toHaveCount(0);
    await expect(page.locator('[data-testid*="generate"], [data-testid*="diff"], [data-testid*="apply-hint"]')).toHaveCount(0);
    expect(calls).toHaveLength(1);
    // vi -> en: the same hints in English
    const viText = await rows.nth(0).locator("li[data-code]").first().innerText();
    await page.getByTestId("lang-en").first().click();
    const enText = await rows.nth(0).locator("li[data-code]").first().innerText();
    expect(enText).not.toBe(viText);
    expect(enText).not.toMatch(/[ăâđêôơư]/i);
    expect(await codesOf(rows.nth(0))).toEqual(["bullet_first_person", "bullet_weak_verb"]);
    await page.getByTestId("lang-vi").first().click();
    // an edited bullet shows the note instead of its hints; the others keep theirs
    await rows.nth(0).locator("textarea").fill("Tham gia phát triển API");
    await expect(rows.nth(0).getByTestId("hint-stale")).toHaveText("Đã sửa, lưu rồi bấm lại");
    expect(await codesOf(rows.nth(0))).toEqual([]);
    expect(await codesOf(rows.nth(1))).toEqual(["bullet_no_action_verb"]);
    await expect(button).toBeDisabled();
    await save(page);
    await expect(rows.nth(0).getByTestId("hint-stale")).toBeVisible(); // still the old answer until the next click
    await button.click();
    await expect(rows.nth(0).getByTestId("hint-stale")).toHaveCount(0);
    expect(await codesOf(rows.nth(0))).toEqual(["bullet_weak_verb"]);
    expect(calls).toHaveLength(2);
  });

  test("14. summary hints with a template, no CV text in the answer, a server with the flag off hides the button", async ({ page }) => {
    await open(page);
    const calls = countAiCalls(page);
    const summary = page.getByTestId("field-basics-summary");
    const button = page.getByTestId("hints-button");
    const askOnce = async () => {
      const answered = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/hints"));
      await button.click();
      return (await answered).text();
    };
    await expect(summary).toHaveValue("");
    const first = await askOnce();
    expect(await codesOf(page.getByTestId("summary-hints"))).toEqual(["summary_missing"]);
    await expect(page.getByTestId("hint-template")).toContainText("Mẫu, thay phần trong [ ] bằng thông tin thật");
    await expect(page.getByTestId("hint-template")).toContainText(/\[[^\]]+\]/);
    await expect(page.getByTestId("summary-hints").locator("button")).toHaveCount(0);
    await summary.fill(SUMMARY);
    await expect(page.locator("#hints-summary").getByTestId("hint-stale")).toBeVisible();
    await save(page);
    const second = await askOnce();
    const codes = await codesOf(page.getByTestId("summary-hints"));
    expect(codes).toContain("summary_no_years");
    expect(codes).toContain("summary_no_skills");
    expect(codes).not.toContain("summary_missing");
    // the answer holds fixed texts and ids only: none of the CV's words
    for (const body of [first, second]) {
      for (const secret of [WEAK, NOUN, GOOD, SUMMARY, "Nguyen Van Mau E2E", user.email, "Tham gia phát triển API"]) expect(body).not.toContain(secret);
    }
    expect(calls).toHaveLength(2);
    // a server that answers 404 cv_studio_hints_disabled hides the button
    await page.route("**/documents/*/hints", (route) => route.fulfill({
      status: 404, contentType: "application/json", body: JSON.stringify({ success: false, error: "Hints are disabled", code: "cv_studio_hints_disabled" }),
    }));
    await button.click();
    await expect(button).toHaveCount(0);
    await expect(page.getByTestId("hints-bar")).toHaveCount(0);
  });
});
