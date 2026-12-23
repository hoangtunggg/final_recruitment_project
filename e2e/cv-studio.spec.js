import { expect, test } from "@playwright/test";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";
import { createJob, deleteJob } from "./support/test-jobs.js";

/**
 * CV Studio against the REAL stack with EVERY CV Studio agent in MOCK mode (no paid LLM calls).
 *
 * !! Run this ONLY against a mock-agent backend, NEVER against staging or production. !!
 * The file is skipped unless E2E_CV_STUDIO=1, and it refuses to run when E2E_API_URL is not localhost
 * (unless E2E_ALLOW_PAID=1, which is meant for a deliberate, paid manual run with fake CVs only).
 *
 *   E2E_CV_STUDIO=1 E2E_API_URL=http://localhost:8088 npx playwright test e2e/cv-studio.spec.js
 *
 * playwright.config.js passes VITE_CV_STUDIO_ENABLED=true to the dev server when E2E_CV_STUDIO=1 and does not reuse
 * a server that is already running (it might have been started with the flag off).
 * CVs are the fake documents in e2e/fixtures (no real person). Selectors use test ids, not copy.
 * The mock stack must report capabilities features.review = true and features.rewrite = true: with M5 the Review and
 * Rewrite buttons stay disabled otherwise and every scenario here times out.
 * The mock review always offers at least one suggestion (fixed rule, still passing the grounding check). Scenarios 2
 * and 5 rely on the spec: the FIRST suggestion has a placeholder (so the dialog opens). Scenario 3 relies on a
 * suggestion that targets a bullet of the document (data-target-bullet on the issue card).
 *
 * Scenarios 6-7 (check a CV against a job / a pasted JD) also need E2E_CV_STUDIO_JD=1 and the backend flag
 * CV_STUDIO_JD_ENABLED=true (worker off, every agent mock; capabilities features.job_check = true). The mock extractor
 * is an alias scan and the mock reviewer marks every pair "used", so a skill named in a bullet is "strong".
 */
const ENABLED = process.env.E2E_CV_STUDIO === "1";
const JD_ENABLED = process.env.E2E_CV_STUDIO_JD === "1";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API_URL);
const FIXTURES = new URL("./fixtures/", import.meta.url).pathname;

test.skip(!ENABLED, "set E2E_CV_STUDIO=1 (mock-agent backend only)");
test.skip(ENABLED && !LOCAL && process.env.E2E_ALLOW_PAID !== "1", "E2E_API_URL must be localhost unless E2E_ALLOW_PAID=1");
test.describe.configure({ mode: "serial" });

const PARSE_TIMEOUT = 30_000;

async function consent(page) {
  await page.getByTestId("consent-checkbox").check();
  await page.getByTestId("consent-accept").click();
  await expect(page.getByTestId("source-picker")).toBeVisible();
}

/**
 * Upload a fake CV, confirm what was read (type a name unless `name` is null, pick a language when asked) and save.
 * Lands on the document page; returns the JSON sent to the save step (POST .../studio/documents).
 */
async function createDocument(page, file, name = "Nguyen Van Mau E2E") {
  await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}${file}`);
  await page.getByTestId("parse-button").click();
  await expect(page.getByTestId("parse-confirmation")).toBeVisible({ timeout: PARSE_TIMEOUT });
  if (name !== null) await page.getByTestId("field-basics-full_name").fill(name);
  const language = page.getByTestId("resume-language");
  if ((await language.inputValue()) === "") await language.selectOption("vi");
  await page.getByTestId("confirm-reviewed").check();
  const saved = page.waitForRequest((r) => r.method() === "POST" && /\/studio\/documents$/.test(r.url()));
  await page.getByTestId("confirm-save").click();
  const payload = (await saved).postDataJSON();
  await expect(page.getByTestId("document-toolbar")).toBeVisible();
  // the title field keeps a usable width next to the toolbar buttons (it was squeezed to ~25px)
  expect((await page.getByTestId("doc-title").boundingBox()).width).toBeGreaterThan(200);
  await expect(page).toHaveURL(/\/cv-studio\/.+/);
  return payload;
}

/** Fills every input of the open suggestion dialog, ticks every confirmation and applies. */
async function fillAndConfirm(dialog) {
  for (const box of await dialog.locator('input[type="text"]').all()) await box.fill("5");
  for (const box of await dialog.locator('input[type="checkbox"]').all()) await box.check();
  await dialog.getByTestId("apply-confirm").click();
  await expect(dialog).toBeHidden();
}

/** Number of files in the user's CV library (new formats must never add one). */
async function libraryCount(request, user) {
  const response = await request.get(`${API_URL}/api/resumes`, { headers: { Authorization: `Bearer ${user.token}` } });
  expect(response.ok()).toBeTruthy();
  const body = await response.json();
  const list = Array.isArray(body) ? body : (body.data ?? body.content ?? body.items ?? body.resumes);
  expect(Array.isArray(list), "unknown /api/resumes body shape").toBeTruthy(); // otherwise "no new file" would be vacuous
  return list.length;
}

const edit = (page, value) => page.getByTestId("field-basics-headline").fill(value);

test("1. consent, two-column PDF, confirm, save, reload keeps the data", async ({ page, request }) => {
  const user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  await expect(page.getByTestId("consent-panel")).toBeVisible();
  await expect(page.getByTestId("consent-checkbox")).not.toBeChecked();
  await expect(page.getByTestId("studio-file-input")).toHaveCount(0); // no file choice before consent
  await consent(page);
  await createDocument(page, "cv-en-two-columns.pdf");
  await page.reload();
  await expect(page.getByTestId("field-basics-full_name")).toHaveValue("Nguyen Van Mau E2E");
});

test("2. review, apply with input, undo, apply again, save, re-check badge", async ({ page, request }) => {
  const user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  await consent(page);
  await createDocument(page, "cv-vi.pdf");
  await page.getByTestId("review-run").click();
  await expect(page.getByTestId("review-status")).toBeVisible({ timeout: PARSE_TIMEOUT });
  await expect(page.getByTestId("review-panel")).not.toContainText(/\/100/); // suggestions only, no score
  const dialog = page.getByTestId("suggestion-dialog");
  await page.getByTestId("apply-button").first().click();
  await expect(dialog).toBeVisible(); // the suggestion has a placeholder: the dialog is required
  await fillAndConfirm(dialog);
  await expect(page.getByTestId("needs-recheck")).toBeVisible();
  await page.getByTestId("undo-button").click();
  await expect(page.getByTestId("needs-recheck")).toHaveCount(0); // nothing applied any more
  const again = page.getByTestId("apply-button").first();
  await expect(again).toBeEnabled(); // undo released the suggestion's conflict_key
  await again.click(); // apply again
  await expect(dialog).toBeVisible();
  await fillAndConfirm(dialog);
  await expect(page.getByTestId("needs-recheck")).toBeVisible();
  await page.getByTestId("save-button").click();
  await expect(page.getByTestId("save-button")).toBeDisabled(); // saved: nothing left to save
  await expect(page.getByTestId("review-stale")).toBeVisible(); // the review belongs to the revision before the save
  await page.getByTestId("review-run").click(); // review the saved revision again
  await expect(page.getByTestId("review-stale")).toHaveCount(0, { timeout: PARSE_TIMEOUT });
  await expect(page.getByTestId("needs-recheck")).toHaveCount(0);
});

test("3. DOCX flow, suggestion for one bullet, stale suggestion changes nothing", async ({ page, request }) => {
  const user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  await consent(page);
  await createDocument(page, "cv-vi.docx");
  await page.getByTestId("rewrite-button").first().click();
  // With blanks to fill the shared dialog opens directly; without any, the preview does.
  await expect(page.getByTestId("before-after")).toBeVisible({ timeout: PARSE_TIMEOUT });
  await page.getByRole("button", { name: /Hủy|Cancel/ }).click();
  await page.getByTestId("review-run").click();
  await expect(page.getByTestId("review-status")).toBeVisible({ timeout: PARSE_TIMEOUT });
  // Edit the bullets WITHOUT saving: the review still belongs to the saved revision, so Apply stays available,
  // but the suggestion was made for the old text.
  const rows = page.getByTestId("bullet-row");
  const bullets = rows.locator("textarea");
  const count = await bullets.count();
  expect(count).toBeGreaterThan(0);
  const texts = [];
  for (let i = 0; i < count; i += 1) {
    await bullets.nth(i).fill(`${await bullets.nth(i).inputValue()} (da sua)`);
    texts.push(await bullets.nth(i).inputValue());
  }
  const dialog = page.getByTestId("suggestion-dialog");
  const notice = page.getByTestId("apply-notice");
  // The issue card that targets the bullet edited above (not just the first card: it may be about the summary).
  const bulletId = await rows.first().getAttribute("data-bullet-id");
  const card = page.locator(`[data-testid="issue-card"][data-target-bullet="${bulletId}"]`);
  await expect(card).not.toHaveCount(0);
  await card.first().getByTestId("apply-button").click();
  await Promise.race([dialog.waitFor({ state: "visible" }), notice.waitFor({ state: "visible" })]);
  if (await dialog.isVisible()) {
    for (const box of await dialog.locator('input[type="text"]').all()) await box.fill("5");
    for (const box of await dialog.locator('input[type="checkbox"]').all()) await box.check();
    await dialog.getByTestId("apply-confirm").click();
  }
  await expect(notice).toHaveAttribute("data-type", "stale");
  for (let i = 0; i < count; i += 1) await expect(bullets.nth(i)).toHaveValue(texts[i]); // the CV did not change
});

test("4. second tab gets 409, other user gets 404, revoke blocks parse but delete works", async ({ browser, request }) => {
  const user = await registerUser(request);
  const a = await (await browser.newContext()).newPage();
  await signInWithToken(a, user, "/cv-studio");
  await consent(a);
  await createDocument(a, "cv-vi.pdf");
  const url = a.url();
  const b = await (await browser.newContext()).newPage();
  await signInWithToken(b, user, url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(b.getByTestId("field-basics-headline")).toBeVisible(); // B has loaded the document before A saves
  await edit(a, "Tab A");
  await a.getByTestId("save-button").click();
  await expect(a.getByTestId("save-state")).toContainText(/bản 2|version 2/); // A's save finished: revision 2 is on screen
  await edit(b, "Tab B");
  await b.getByTestId("save-button").click();
  await expect(b.getByTestId("conflict-banner")).toBeVisible();
  await expect(b.getByTestId("conflict-banner")).toContainText(/\d/); // current revision shown
  const other = await registerUser(request);
  const c = await (await browser.newContext()).newPage();
  await signInWithToken(c, other, url.replace(/^https?:\/\/[^/]+/, ""));
  await expect(c.getByTestId("studio-error")).toBeVisible();
  await a.goto("/cv-studio");
  await a.getByTestId("consent-revoke").click();
  await a.getByTestId("studio-confirm-ok").click();
  await expect(a.getByTestId("consent-panel")).toBeVisible();
  await expect(a.getByTestId("studio-file-input")).toHaveCount(0);
  await expect(a.getByTestId("document-row")).toHaveCount(1);
  await a.getByRole("button", { name: /Xóa|Delete/ }).first().click();
  await a.getByTestId("studio-confirm-ok").click();
  await expect(a.getByTestId("document-row")).toHaveCount(0);
});

test("5. English, keyboard dialog, print media hides controls", async ({ page, request }) => {
  const user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  await page.evaluate(() => localStorage.setItem("lang", "en"));
  await page.reload();
  await consent(page);
  await createDocument(page, "cv-vi.pdf");
  await page.getByTestId("review-run").click();
  await expect(page.getByTestId("review-status")).toBeVisible({ timeout: PARSE_TIMEOUT });
  const apply = page.getByTestId("apply-button").first();
  await apply.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByTestId("suggestion-dialog");
  await expect(dialog).toBeVisible(); // the first suggestion has a placeholder
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(apply).toBeFocused();
  await page.getByTestId("open-print").click();
  await expect(page.getByTestId("printable-resume")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("print-button")).toBeHidden();
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByTestId("printable-resume")).toBeVisible();
});

test("8. TXT, MD, ODT and RTF reach the save step with their own source_format and add nothing to the CV library", async ({ page, request }) => {
  const user = await registerUser(request);
  const before = await libraryCount(request, user);
  await signInWithToken(page, user, "/cv-studio");
  await consent(page);
  const input = page.getByTestId("studio-file-input");
  await expect(input).toHaveAttribute("accept", /\.rtf/); // capabilities loaded
  const tokens = (await input.getAttribute("accept")).split(",");
  for (const ext of [".txt", ".md", ".odt", ".rtf"]) expect(tokens).toContain(ext);
  for (const bad of [".doc", "application/msword"]) expect(tokens).not.toContain(bad);
  for (const ext of ["txt", "md", "odt", "rtf"]) {
    const payload = await createDocument(page, `cv-vi.${ext}`, `Nguyen Format ${ext}`);
    expect(payload.extraction_info.source_format, ext).toBe(ext);
    expect(payload.source_resume_id).toBeUndefined();
    await page.goto("/cv-studio");
    await expect(page.getByTestId("source-picker")).toBeVisible();
  }
  expect(await libraryCount(request, user)).toBe(before);
});

for (const ext of ["txt", "odt"]) {
  test(`8b. Vietnamese diacritics survive a .${ext} upload`, async ({ page, request }) => {
    const user = await registerUser(request);
    await signInWithToken(page, user, "/cv-studio");
    await consent(page);
    await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}cv-vi-diacritics.${ext}`);
    await page.getByTestId("parse-button").click();
    await expect(page.getByTestId("parse-confirmation")).toBeVisible({ timeout: PARSE_TIMEOUT });
    await expect(page.getByTestId("field-basics-full_name")).toHaveValue("Nguyễn Văn Mẫu");
    await expect(page.getByTestId("parse-confirmation")).toContainText("Tối ưu truy vấn SQL, giảm thời gian phản hồi");
  });
}

// What the server answers (415 cv_invalid_format + details.reason) for files that carry an allowed extension but a bad content.
const REFUSED = [
  ["cv-legacy-renamed.docx", "legacy_doc"],
  ["cv-encrypted.docx", "password_protected"],
  ["cv-encrypted.odt", "password_protected"],
  ["cv-utf16-nobom.txt", "unsupported_encoding"],
  ["cv-cp1258.txt", "unsupported_encoding"],
  ["cv-embedded.odt", "embedded_object"],
  ["cv-html.txt", "unsupported"],
];
for (const [file, reason] of REFUSED) {
  test(`8c. ${file} is refused by the server as ${reason}, and the message goes when a good file is picked`, async ({ page, request }) => {
    const user = await registerUser(request);
    const before = await libraryCount(request, user);
    await signInWithToken(page, user, "/cv-studio");
    await consent(page);
    await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}${file}`);
    await page.getByTestId("parse-button").click();
    const error = page.getByTestId("studio-error");
    await expect(error).toBeVisible({ timeout: PARSE_TIMEOUT });
    await expect(error).toHaveAttribute("data-code", "cv_invalid_format");
    await expect(error).toHaveAttribute("data-key", `errors.cvInvalidFormat.${reason}`);
    await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}cv-vi.docx`);
    await expect(error).toHaveCount(0);
    await expect(page.getByTestId("parse-button")).toBeEnabled();
    expect(await libraryCount(request, user)).toBe(before);
  });
}

test("9. a legacy .doc shows the Save As DOCX guidance and is never sent", async ({ page, request }) => {
  const user = await registerUser(request);
  const parses = [];
  page.on("request", (r) => r.url().includes("/cv-studio/parse") && parses.push(r.url()));
  await signInWithToken(page, user, "/cv-studio");
  await consent(page);
  await page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}cv-legacy.doc`);
  const alert = page.getByTestId("source-picker").getByRole("alert");
  await expect(alert).toContainText(/Lưu dưới dạng|Save As/); // only the legacy guidance says this, the generic message does not
  await expect(alert).toContainText(/online/i);
  await expect(page.getByTestId("parse-button")).toBeDisabled();
  expect(parses).toEqual([]);
});

test.describe("JD", () => {
  test.skip(!JD_ENABLED, "set E2E_CV_STUDIO_JD=1 (backend CV_STUDIO_JD_ENABLED=true, mock agents)");

  test("6. check a CV against a job: strong / weak / missing, evidence link, confirm, stale JD", async ({ browser, request }) => {
    const employer = await registerUser(request, { role: "employer", name: "E2E Employer" });
    const job = await createJob(request, employer, {
      skills: "Node.js, Docker, Kafka",
      description: "Build backend services with Node.js, Docker and Kafka.",
      requirements: "Node.js\nDocker\nKafka",
      responsibilities: "Build services",
    });
    try {
      const seeker = await registerUser(request);
      const page = await (await browser.newContext()).newPage();
      await signInWithToken(page, seeker, `/jobs/${job.id}`);
      await page.getByTestId("job-cv-check-cta").click();
      await expect(page).toHaveURL(/\/cv-studio\?jobId=/);
      await consent(page);
      await createDocument(page, "cv-vi.pdf");
      await expect(page).toHaveURL(new RegExp(`/cv-studio/.+\\?jobId=${job.id}`));
      await expect(page.getByTestId("jd-source-job")).toBeChecked();

      // One experience item with exactly one bullet naming Node.js and the tech stack Docker; Kafka stays missing.
      await page.getByTestId("add-experience").click();
      const item = page.getByTestId("item-experience").last();
      await item.getByTestId("add-bullet").click();
      await item.locator("textarea").first().fill("Phát triển REST API bằng Node.js cho hệ thống tuyển dụng");
      await item.getByLabel(/Công nghệ|Technologies/).fill("Docker");
      await item.getByLabel(/Công nghệ|Technologies/).press("Enter");
      await page.getByTestId("save-button").click();
      await expect(page.getByTestId("save-state")).toContainText(/bản 2|version 2/);

      await page.getByTestId("review-run").click();
      await expect(page.getByTestId("skill-match-table")).toBeVisible({ timeout: 60_000 });
      const row = (name) => page.getByTestId("skill-row").filter({ hasText: name });
      await expect(row("Node.js")).toHaveAttribute("data-status", "strong");
      await row("Node.js").getByTestId("skill-evidence-link").first().click();
      await expect(item.locator("textarea").first()).toBeFocused();
      await expect(row("Docker")).toHaveAttribute("data-status", "weak");
      await expect(row("Kafka")).toHaveAttribute("data-status", "missing");
      await expect(row("Kafka").getByRole("button")).toHaveCount(0);

      await row("Docker").getByTestId("skill-confirm").click();
      const dialog = page.getByTestId("suggestion-dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByTestId("apply-confirm")).toBeDisabled();
      await fillAndConfirm(dialog);
      await expect(page.getByTestId("needs-recheck")).toBeVisible();

      await page.reload();
      await expect(page.getByTestId("skill-match-table")).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("jd-unknown")).toHaveCount(0);

      await request.put(`${API_URL}/api/jobs/${job.id}`, {
        headers: { Authorization: `Bearer ${employer.token}` },
        data: { ...job, requirements: "Node.js\nDocker\nKafka\nRust" },
      });
      await page.reload();
      await expect(page.getByTestId("jd-stale").or(page.getByTestId("jd-unknown"))).toBeVisible({ timeout: 30_000 });
      await expect(page.getByTestId("freshness-review-again")).toBeVisible();

      // An employer does not get the candidate button.
      const other = await (await browser.newContext()).newPage();
      await signInWithToken(other, employer, `/jobs/${job.id}`);
      await expect(other.getByTestId("job-detail")).toBeVisible();
      await expect(other.getByTestId("job-cv-check-cta")).toHaveCount(0);
    } finally {
      await deleteJob(request, employer, job.id);
    }
  });

  test("7. pasted JD never reaches the URL or browser storage", async ({ page, request }) => {
    const marker = `zq${Date.now()}marker`;
    const jd = `Backend engineer for ${marker}. Requirements: Node.js, Docker and REST APIs. Responsibilities: build services.`;
    const user = await registerUser(request);
    await signInWithToken(page, user, "/cv-studio");
    await consent(page);
    await createDocument(page, "cv-vi.pdf");
    await page.getByTestId("jd-source-pasted").check();
    await page.getByTestId("jd-paste-input").fill("quá ngắn");
    await expect(page.getByTestId("jd-analyze")).toBeDisabled();
    await page.getByTestId("jd-paste-input").fill(jd);
    await page.getByTestId("jd-analyze").click();
    await expect(page.getByTestId("jd-detected")).toBeVisible({ timeout: PARSE_TIMEOUT });
    await page.getByTestId("review-run").click();
    await expect(page.getByTestId("skill-match-table")).toBeVisible({ timeout: 60_000 });
    expect(page.url()).not.toContain(marker);
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(stored).not.toContain(marker);
  });
});
