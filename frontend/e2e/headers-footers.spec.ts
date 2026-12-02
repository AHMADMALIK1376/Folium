import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { documentAction } from "./support/editor";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const headers = (page: Page) => page.locator(".folium-hf-header");
const footers = (page: Page) => page.locator(".folium-hf-footer");
const headerOn = (page: Page, n: number) => page.locator(`.folium-hf-header[data-hf-page="${n}"]`);
const footerOn = (page: Page, n: number) => page.locator(`.folium-hf-footer[data-hf-page="${n}"]`);
const editing = (page: Page) => page.getByTestId("header-footer-editor");

/** Three pages, by manual breaks. */
async function threePages(page: Page) {
  await body(page).click();
  await page.keyboard.type("One");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Two");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Three");
  await expect(page.getByTestId("page-indicator")).toHaveText("Page 3 of 3");
}

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("hf"));
  await openNewDocument(page);
});

test("a header edit applies to every page, and is kept", async ({ page }) => {
  await threePages(page);

  await documentAction(page, "Header & footer");
  await expect(editing(page)).toBeVisible();
  await expect(page.getByRole("toolbar", { name: "Header and footer" })).toBeVisible();
  await expect(editing(page)).toContainText("Header · all pages");

  await page.keyboard.type("Acme Ltd");
  await page.keyboard.press("Escape");
  await expect(editing(page)).toHaveCount(0);

  await expect(headers(page)).toHaveCount(3);
  for (const n of [1, 2, 3]) await expect(headerOn(page, n)).toHaveText("Acme Ltd");

  await saved(page);
  await page.screenshot({ path: "test-results/headers-footers/header.png", fullPage: true });
  await page.reload();
  await expect(headerOn(page, 3)).toHaveText("Acme Ltd");

  // And typing in the body still works once the header is closed.
  await body(page).click();
  await page.keyboard.type(" more");
  await expect(body(page)).toContainText("more");
});

test("a double-click opens the header on that page; a different first page leaves the cover bare", async ({
  page,
}) => {
  await threePages(page);

  await headerOn(page, 2).dblclick();
  await expect(editing(page)).toBeVisible();
  await page.keyboard.type("Q4 Proposal");

  await page.getByRole("checkbox", { name: "Different first page" }).check();
  await expect(editing(page)).toContainText("Header · all pages but the first");
  await page.keyboard.press("Escape");

  await expect(headerOn(page, 1)).toHaveText("");
  await expect(headerOn(page, 2)).toHaveText("Q4 Proposal");
  await expect(headerOn(page, 3)).toHaveText("Q4 Proposal");
});

test("'Page x of y' fills in each page and updates as the document grows", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Start");

  await documentAction(page, "Header & footer");
  await page.getByRole("button", { name: "Page x of y" }).click();
  await expect(headerOn(page, 1)).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(headerOn(page, 1)).toHaveText("Page 1 of 1");

  // Typing on: a new page, and every header's count follows.
  await body(page).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Next");

  await expect(headerOn(page, 1)).toHaveText("Page 1 of 2");
  await expect(headerOn(page, 2)).toHaveText("Page 2 of 2");
});

test("page numbers from the options: position, alignment and style", async ({ page }) => {
  await threePages(page);

  await documentAction(page, "Header & footer");
  await page.getByRole("button", { name: /^Page number/ }).click();
  const form = page.getByRole("form", { name: "Page numbers" });
  await form.getByRole("button", { name: "Right" }).click();
  await form.getByRole("button", { name: "i, ii, iii" }).click();
  await form.getByRole("button", { name: "Insert" }).click();
  await page.getByRole("toolbar", { name: "Header and footer" }).getByRole("button", { name: /^Close/ }).click();

  await expect(footerOn(page, 1)).toHaveText("i");
  await expect(footerOn(page, 2)).toHaveText("ii");
  await expect(footerOn(page, 3)).toHaveText("iii");
  // On the right.
  await expect(footerOn(page, 2).locator(".folium-hf-right")).toHaveText("ii");
  await expect(footers(page)).toHaveCount(3);
});

test("headers print as the page's own margin boxes", async ({ page }) => {
  await threePages(page);
  await documentAction(page, "Header & footer");
  await page.keyboard.type("Acme Ltd");
  await page.keyboard.press("Escape");

  const css = await page.evaluate(() => [...document.querySelectorAll("style")].map((s) => s.textContent).join("\n"));
  expect(css).toContain('@top-left { content: "Acme Ltd"');

  await page.emulateMedia({ media: "print" });
  await expect(headerOn(page, 2)).toBeHidden();
});
