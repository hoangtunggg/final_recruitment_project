import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { API_URL } from "./support/test-users.js";

/**
 * Admin runtime settings (spec 021): the tabs "AI & hạn mức", "Trọng số chấm" and "Lịch sử thay đổi" of /admin/settings, against the
 * live backend, logged in as the staging test admin through the UI. It WRITES to the shared configuration, so it only runs when
 * E2E_RUNTIME_SETTINGS=1 and the backend already has the runtime routes (deploy user-service first). Before it changes anything it
 * records which keys carry a value saved on the UI, and puts exactly those back at the end (also when a step fails).
 * Texts come from the same adminOps dictionaries the app uses.
 */
const ADMIN = { email: process.env.E2E_ADMIN_EMAIL, password: process.env.E2E_ADMIN_PASSWORD };
test.skip(!ADMIN.email || !ADMIN.password, "set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run admin specs");
test.skip(process.env.E2E_RUNTIME_SETTINGS !== "1", "set E2E_RUNTIME_SETTINGS=1: this spec changes and resets shared runtime settings");

const KEY = "interview.helper_daily_limit"; // a daily limit: harmless to change for a few seconds
const dictionary = (lang) => JSON.parse(fs.readFileSync(new URL(`../src/i18n/locales/${lang}/adminOps.json`, import.meta.url), "utf8"));

const collectProblems = (page) => {
  const problems = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.push(`console.error: ${msg.text()}`);
    if (msg.type() === "warning" && msg.text().includes("[i18n] missing")) problems.push(msg.text());
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
};

const loginAsAdmin = async (page) => {
  await page.goto("/login");
  await page.locator("input[type=email]").fill(ADMIN.email);
  await page.locator("input[type=password]").fill(ADMIN.password);
  await page.locator("button[type=submit]").click();
  await page.waitForURL("**/admin", { timeout: 30_000 });
};

const api = (request, token) => ({
  items: async () => (await (await request.get(`${API_URL}/api/settings/runtime`, { headers: { Authorization: `Bearer ${token}` } })).json()).data.items,
  put: (changes) => request.put(`${API_URL}/api/settings/runtime`, { headers: { Authorization: `Bearer ${token}` }, data: { changes } }),
  reset: (keys) => request.post(`${API_URL}/api/settings/runtime/reset`, { headers: { Authorization: `Bearer ${token}` }, data: { keys } }),
});

/** Puts the runtime settings back as `before` (items with source "ui" at the start) had them: strays reset, lost or changed ones saved again. */
async function restore(client, before) {
  const savedBefore = new Map(before.filter((item) => item.source === "ui").map((item) => [item.key, item.value]));
  const now = new Map((await client.items()).map((item) => [item.key, item]));
  const stray = [...now.values()].filter((item) => item.source === "ui" && !savedBefore.has(item.key)).map((item) => item.key);
  if (stray.length) await client.reset(stray);
  const changes = [];
  for (const [key, value] of savedBefore) {
    const current = now.get(key); // version 0 when the row is gone
    if (current.source !== "ui" || JSON.stringify(current.value) !== JSON.stringify(value)) changes.push({ key, value, version: current.version });
  }
  if (changes.length) await client.put(changes);
}

test("admin changes a limit on the UI, sees source UI, resets it, and both changes are in the history", async ({ page, request }) => {
  const problems = collectProblems(page);
  await page.addInitScript(() => localStorage.setItem("lang", "vi"));
  const dict = dictionary("vi").settings;
  await loginAsAdmin(page);
  const client = api(request, await page.evaluate(() => localStorage.getItem("token")));
  const before = await client.items(); // recorded before the first change; restored in finally
  const original = before.find((item) => item.key === KEY);
  const next = original.value < original.max ? original.value + 1 : original.value - 1;

  const openTab = async (label) => {
    await page.goto("/admin/settings");
    await page.getByRole("navigation", { name: dict.tabsLabel }).getByRole("button", { name: label, exact: true }).click();
  };
  const field = page.getByTestId(`runtime-field-${KEY}`);
  const source = page.getByTestId(`runtime-source-${KEY}`);
  const banner = page.getByRole("alert").filter({ hasText: /\S/ });

  try {
    await openTab(dict.tabs.runtimeLimits);
    await expect(field).toBeVisible({ timeout: 20_000 });

    // A value outside the range is stopped at the field, before anything is sent.
    await field.fill(String(original.max + 1));
    await expect(page.getByTestId("runtime-save")).toBeDisabled();
    await expect(page.locator(`[id="runtime-${KEY}-error"]`)).toContainText(dict.runtime.reasons.above_max.replace("{{max}}", String(original.max)));

    // A child flag is held back while its parent is off in the draft (nothing is saved; the reload below drops the draft).
    const parent = page.getByTestId("runtime-field-cv_studio.enabled");
    const childNote = page.getByTestId("runtime-needs-parent-cv_studio.jd.enabled");
    await parent.uncheck();
    await expect(childNote).toBeVisible();
    await expect(page.getByTestId("runtime-field-cv_studio.jd.enabled")).toBeDisabled();
    await parent.check();
    await expect(childNote).toBeHidden();
    await openTab(dict.tabs.runtimeLimits);

    // Save a valid value: banner, source UI, still there after a reload.
    await field.fill(String(next));
    await page.getByTestId("runtime-save").click();
    await expect(banner.filter({ hasText: dict.runtime.feedback.saved })).toBeVisible();
    await expect(source).toHaveAttribute("data-source", "ui");
    await openTab(dict.tabs.runtimeLimits);
    await expect(field).toHaveValue(String(next));
    await expect(source).toHaveAttribute("data-source", "ui");

    // Reset the tab: the value comes from env / default again.
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByTestId("runtime-reset").click();
    await expect(banner.filter({ hasText: dict.runtime.feedback.resetDone.replace("{{tab}}", dict.tabs.runtimeLimits) })).toBeVisible();
    await expect(source).not.toHaveAttribute("data-source", "ui");
    await expect(field).toHaveValue(String(original.env_value ?? original.default));

    // Both are in the history, newest first: the reset, then the save with its old and new value.
    await openTab(dict.tabs.history);
    const keyRows = page.locator(`[data-testid="history-row"][data-key="${KEY}"]`);
    await expect(keyRows.first()).toHaveAttribute("data-action", "reset");
    await expect(keyRows.and(page.locator('[data-action="set"]')).first()).toContainText(String(next));
    await page.getByTestId("history-filter").selectOption(KEY);
    await expect(page.getByTestId("history-row").first()).toHaveAttribute("data-key", KEY);
    expect(problems).toEqual([]);
  } finally {
    await restore(client, before);
  }
});

test("the scoring tab shows the running total and keeps Save off until the group weights add up to 100", async ({ page }) => {
  const problems = collectProblems(page);
  await page.addInitScript(() => localStorage.setItem("lang", "vi"));
  const dict = dictionary("vi").settings;
  await loginAsAdmin(page);
  await page.goto("/admin/settings");
  await page.getByRole("navigation", { name: dict.tabsLabel }).getByRole("button", { name: dict.tabs.scoring, exact: true }).click();

  const skills = page.getByTestId("scoring-field-group_weight.skills");
  const total = page.getByTestId("scoring-total");
  await expect(skills).toBeVisible({ timeout: 20_000 });
  await expect(total).toContainText("100 / 100");
  await skills.fill(String(Number(await skills.inputValue()) - 5)); // nothing is saved: Save stays off
  await expect(total).toContainText("95 / 100");
  await expect(page.getByTestId("runtime-save")).toBeDisabled();
  await expect(page.getByRole("alert").filter({ hasText: "95" })).toBeVisible();

  const strong = page.getByTestId("scoring-field-factor.strong");
  await strong.fill("0");
  await expect(page.getByRole("alert").filter({ hasText: dict.runtime.reasons.order_factor })).toBeVisible();
  expect(problems).toEqual([]);
});
