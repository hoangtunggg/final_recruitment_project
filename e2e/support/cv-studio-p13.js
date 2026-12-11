import { expect } from "@playwright/test";

/** Every POST to the CV Studio AI routes (parse / review / rewrite / generate). */
export function recordAiPosts(page) {
  const posts = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/interviews/cv-studio/")) posts.push({ url: r.url(), body: r.postData() ?? "" });
  });
  return posts;
}

/** Every request (any method) to the review / generate routes: a tab change, typing or saving must never add one. */
export function countAiCalls(page) {
  const calls = [];
  page.on("request", (r) => {
    if (/\/interviews\/cv-studio\/documents\/[^/]+\/(review|generate)$/.test(new URL(r.url()).pathname)) calls.push(r.url());
  });
  return calls;
}

export const save = async (page) => {
  await page.getByTestId("save-button").click();
  await expect(page.getByTestId("save-button")).toBeDisabled();
};


/** A generated suggestion with blanks ([số liệu] / [kết quả]) cannot be applied until every blank holds a real value. */
export async function fillBlanks(dialog) {
  for (const key of ["metric", "result"]) {
    const input = dialog.getByTestId(`input-${key}`);
    if ((await input.count()) === 0) continue;
    await expect(dialog.getByTestId("apply-confirm")).toBeDisabled();
    await input.fill("giảm 30% thời gian xử lý");
  }
}
