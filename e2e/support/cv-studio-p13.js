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

