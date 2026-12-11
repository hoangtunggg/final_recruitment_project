import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { API_URL, registerUser, signInWithToken } from "./support/test-users.js";

/**
 * CV Studio phase 11: local OCR (photos, scanned and mixed PDFs). Every agent is a mock; OCR itself is real.
 *
 * !! Mock-agent backend only, never staging or production. Refuses a non-localhost E2E_API_URL (unless E2E_ALLOW_PAID=1). !!
 *
 *   E2E_CV_STUDIO=1 E2E_CV_STUDIO_OCR=1 E2E_API_URL=http://localhost:8088 npx playwright test e2e/cv-studio-ocr.spec.js
 *
 * Scenarios 10-11 need E2E_CV_STUDIO_OCR=1: backend RESUME_OCR_ENABLED=true and an ai-service image with Tesseract (vie + eng).
 * Scenarios 12-14 route-fulfil capabilities / the parse answer, so they also run on a plain mock stack (E2E_CV_STUDIO=1 only).
 * CVs are the fake documents made by scripts/make-cv-ocr-fixtures.py. Selectors use test ids, not copy.
 */
const ENABLED = process.env.E2E_CV_STUDIO === "1";
const OCR = process.env.E2E_CV_STUDIO_OCR === "1";
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/.test(API_URL);
const FIXTURES = new URL("./fixtures/", import.meta.url).pathname;
const BASE_RESUME = JSON.parse(readFileSync(new URL("../src/utils/resume-studio/fixtures/v1/apply-suggestion-cases.v1.json", import.meta.url), "utf8")).resumes.base;

test.skip(!ENABLED, "set E2E_CV_STUDIO=1 (mock-agent backend only)");
test.skip(ENABLED && !LOCAL && process.env.E2E_ALLOW_PAID !== "1", "E2E_API_URL must be localhost unless E2E_ALLOW_PAID=1");
test.describe.configure({ mode: "serial" });

const PARSE_TIMEOUT_OCR = 90_000;
const IMAGE_FORMATS = [
  { id: "jpg", extensions: [".jpg", ".jpeg"], ocr: true },
  { id: "png", extensions: [".png"], ocr: true },
  { id: "webp", extensions: [".webp"], ocr: true },
];
const isImageFormat = (f) => IMAGE_FORMATS.some((i) => i.id === f.id);

/** Answers the capabilities request with the real body, images added (offer = true) or removed (offer = false). */
async function routeCapabilities(page, offer) {
  await page.route("**/interviews/ai/resume/capabilities", async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    const body = json && "data" in json ? json.data : json;
    const formats = (body.formats ?? []).filter((f) => !isImageFormat(f));
    body.formats = offer ? [...formats, ...IMAGE_FORMATS] : formats;
    await route.fulfill({ response, json: "data" in json ? { ...json, data: body } : body });
  });
}

async function start(page, request) {
  const user = await registerUser(request);
  await signInWithToken(page, user, "/cv-studio");
  await page.getByTestId("consent-checkbox").check();
  await page.getByTestId("consent-accept").click();
  await expect(page.getByTestId("source-picker")).toBeVisible();
  return user;
}

const choose = (page, file) => page.getByTestId("studio-file-input").setInputFiles(`${FIXTURES}${file}`);

/** Reads the file, then (on the confirmation screen) types a name, confirms everything and saves; returns the saved extraction_info. */
async function parseAndSave(page, file) {
  await choose(page, file);
  await page.getByTestId("parse-button").click();
  await expect(page.getByTestId("parse-confirmation")).toBeVisible({ timeout: PARSE_TIMEOUT_OCR });
  await expect(page.getByTestId("ocr-notice")).toBeVisible();
  await page.getByTestId("field-basics-full_name").fill("Nguyen Van Mau E2E");
  const language = page.getByTestId("resume-language");
  if ((await language.inputValue()) === "") await language.selectOption("vi");
  await page.getByTestId("confirm-reviewed").check();
  const saved = page.waitForRequest((r) => r.method() === "POST" && /\/studio\/documents$/.test(r.url()));
  await page.getByTestId("confirm-save").click();
  const payload = (await saved).postDataJSON();
  await expect(page.getByTestId("document-toolbar")).toBeVisible();
  return payload.extraction_info;
}

test("10. a PNG photo is read by OCR, every field needs review, saved as image/ocr", async ({ page, request }) => {
  test.skip(!OCR, "set E2E_CV_STUDIO_OCR=1 (backend with RESUME_OCR_ENABLED=true and Tesseract)");
  await start(page, request);
  await expect(page.getByTestId("studio-file-input")).toHaveAttribute("accept", /image\/png/);
  await expect(page.getByTestId("ocr-guidance")).toBeVisible();
  await choose(page, "cv-vi.png");
  await expect(page.getByTestId("image-note")).toBeVisible();
  await page.getByTestId("parse-button").click();
  const waiting = page.getByTestId("parse-waiting");
  await expect(waiting).toBeVisible();
  expect(await waiting.innerText()).not.toContain("%");
  await expect(page.getByTestId("parse-confirmation")).toBeVisible({ timeout: PARSE_TIMEOUT_OCR });
  await expect(page.getByTestId("ocr-notice")).toBeVisible();
  for (const label of await page.getByTestId("field-confidence").all()) {
    await expect(label).toHaveAttribute("data-confidence", /^(needs_review|missing)$/);
  }
  await page.getByTestId("field-basics-full_name").fill("Nguyen Van Mau E2E");
  const language = page.getByTestId("resume-language");
  if ((await language.inputValue()) === "") await language.selectOption("vi");
  await page.getByTestId("confirm-reviewed").check();
  const saved = page.waitForRequest((r) => r.method() === "POST" && /\/studio\/documents$/.test(r.url()));
  await page.getByTestId("confirm-save").click();
  const info = (await saved).postDataJSON().extraction_info;
  expect(info).toMatchObject({ source_format: "image", extraction_method: "ocr", ocr_used: true });
});

test("11. scanned and mixed PDFs reach confirmation with the OCR notice", async ({ page, request }) => {
  test.skip(!OCR, "set E2E_CV_STUDIO_OCR=1 (backend with RESUME_OCR_ENABLED=true and Tesseract)");
  await start(page, request);
  expect(await parseAndSave(page, "cv-scan.pdf")).toMatchObject({ source_format: "pdf", extraction_method: "ocr", ocr_used: true });
  await page.goto("/cv-studio");
  await expect(page.getByTestId("source-picker")).toBeVisible();
  expect(await parseAndSave(page, "cv-mixed.pdf")).toMatchObject({ source_format: "pdf", extraction_method: "mixed", ocr_used: true });
});

test("12. low-confidence lines and fields are marked, one summary item, editing clears the badge", async ({ page, request }) => {
  await routeCapabilities(page, true);
  const resume = { ...BASE_RESUME, basics: { ...BASE_RESUME.basics, headline: "Kỹ sư phần mềm" } };
  await page.route("**/interviews/cv-studio/parse", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      json: {
        resume,
        extraction_info: { source_format: "image", extraction_method: "ocr", ocr_used: true },
        field_confidence: { "basics/headline": "needs_review" },
        warnings: [
          { code: "low_ocr_confidence", target: null, lines: [4, 11] },
          { code: "low_ocr_confidence", target: "basics/headline", lines: [4] },
        ],
        unassigned_lines: [{ line: 11, text: "dong doc khong ro", reason: "unclassified" }],
        flags: {},
        metadata: {},
      },
    }),
  );
  await start(page, request);
  await choose(page, "cv-vi.png");
  await page.getByTestId("parse-button").click();
  await expect(page.getByTestId("parse-confirmation")).toBeVisible();
  const badge = page.getByTestId("ocr-low");
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveAttribute("data-key", "basics/headline");
  await expect(badge).not.toBeEmpty(); // words, not colour only
  await expect(page.getByTestId("unassigned-low")).toHaveCount(1);
  await expect(page.getByTestId("parse-warnings").locator("li")).toHaveCount(1);
  await page.getByTestId("field-basics-headline").fill("Kỹ sư phần mềm cao cấp");
  await expect(page.getByTestId("ocr-low")).toHaveCount(0);
  await expect(page.getByTestId("unassigned-low")).toHaveCount(1);
});

test("13. OCR failure, timeout and a huge image have their own messages", async ({ page, request }) => {
  await routeCapabilities(page, true);
  let next = { status: 422, error: "cv_unreadable", details: { reason: "ocr_failed" } };
  await page.route("**/interviews/cv-studio/parse", (route) =>
    route.fulfill({ status: next.status, contentType: "application/json", json: { success: false, error: "x", code: next.error, details: next.details } }),
  );
  await start(page, request);
  await choose(page, "cv-vi.png");
  const cases = [
    [{ status: 422, error: "cv_unreadable", details: { reason: "ocr_failed" } }, "errors.cvUnreadableOcr.failed"],
    [{ status: 422, error: "cv_unreadable", details: { reason: "ocr_timeout" } }, "errors.cvUnreadableOcr.timeout"],
    [{ status: 413, error: "cv_too_large", details: { limit: "pixels" } }, "errors.cvImageTooLarge"],
  ];
  for (const [response, key] of cases) {
    next = response;
    await page.getByTestId("parse-button").click();
    await expect(page.getByTestId("studio-error")).toHaveAttribute("data-error-key", key);
    await expect(page.getByTestId("parse-waiting")).toHaveCount(0);
  }
});

test("14. without OCR in capabilities, images are not offered and nothing is sent", async ({ page, request }) => {
  await routeCapabilities(page, false);
  const parses = [];
  page.on("request", (r) => r.url().includes("/cv-studio/parse") && parses.push(r.url()));
  await start(page, request);
  const input = page.getByTestId("studio-file-input");
  await expect(input).toHaveAttribute("accept", /\.pdf/);
  expect(await input.getAttribute("accept")).not.toMatch(/\.png|\.jpe?g|\.webp|image\//);
  await expect(page.getByTestId("ocr-guidance")).toHaveCount(0);
  await expect(page.getByText(/\.(png|jpg|jpeg|webp)/i)).toHaveCount(0);
  await choose(page, "cv-vi.png");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByTestId("parse-button")).toBeDisabled();
  expect(parses).toHaveLength(0);
});
