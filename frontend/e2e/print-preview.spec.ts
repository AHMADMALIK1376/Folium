import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { documentAction } from "./support/editor";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const indicator = (page: Page) => page.getByTestId("page-indicator");
const previewDialog = (page: Page) => page.getByRole("dialog", { name: /print preview/i });

/** `count` pages by manual break — fast and exact, where page-view.spec.ts's
 *  own long-text test is about the wrapping itself rather than the count. */
async function pagesOf(page: Page, count: number) {
  await body(page).click();
  for (let i = 1; i <= count; i++) {
    await page.keyboard.type(`Page ${i}`);
    if (i < count) await page.keyboard.press("Control+Enter");
  }
  await expect(indicator(page)).toHaveText(`Page ${count} of ${count}`);
}

/** Stubs window.print so a real OS print dialog never opens, and records
 *  each call. Installed before the first navigation: window.print is reached
 *  only through a fresh page load's own globals, so an init script is the one
 *  place that reliably survives Folium's redirect from sign-up to the editor. */
async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __printCalls: number }).__printCalls = 0;
    window.print = () => {
      (window as unknown as { __printCalls: number }).__printCalls += 1;
    };
  });
}

const printCalls = (page: Page) => page.evaluate(() => (window as unknown as { __printCalls: number }).__printCalls);

test.beforeEach(async ({ page }) => {
  test.slow();
  await stubPrint(page);
  await signUp(page, uniqueEmail("print"));
  await openNewDocument(page);
});

test("Print preview is its own item in the ⋯ menu, beside Export", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("A short document");

  await documentAction(page, "Print preview…");

  await expect(previewDialog(page)).toBeVisible();
  await expect(previewDialog(page)).toContainText("1 page");
});

test("prints a 20-page document with headers: the hard rule, by construction", async ({ page }) => {
  // #69's acceptance scenario. Continuous view has no pagination at all
  // (pagination.ts only measures in Page view), so this starts there
  // deliberately: Print preview forcing Page view is the behaviour under
  // test, not a given.
  await pagesOf(page, 20);
  await page.getByRole("button", { name: "Continuous" }).click();
  await expect(page.getByRole("button", { name: "Continuous" })).toHaveAttribute("aria-pressed", "true");

  await documentAction(page, "Header & footer");
  await expect(page.getByTestId("header-footer-editor")).toBeVisible();
  await page.keyboard.type("Acme Workspace Migration");
  await page.keyboard.press("Escape");

  await documentAction(page, "Print preview…");

  const dialog = previewDialog(page);
  await expect(dialog).toBeVisible();
  // Page view, forced back on for the preview: the count it shows is exactly
  // the one the hard rule is about.
  await expect(page.getByRole("button", { name: "Page" })).toHaveAttribute("aria-pressed", "true");
  await expect(dialog).toContainText("20 pages");
  await expect(dialog.getByRole("button", { name: /^print — 20 pages$/i })).toBeVisible();
  await expect(dialog.getByText("Acme Workspace Migration").first()).toBeVisible();

  await dialog.getByRole("button", { name: /^print — 20 pages$/i }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => printCalls(page)).toBe(1);
});

test("a custom page range is validated before Print is offered", async ({ page }) => {
  await pagesOf(page, 20);
  await documentAction(page, "Print preview…");
  const dialog = previewDialog(page);
  await expect(dialog).toContainText("20 pages");

  await dialog.getByRole("radio", { name: /custom range/i }).click();
  await dialog.getByLabel(/from page/i).fill("5");
  await dialog.getByLabel(/to page/i).fill("25");

  await expect(dialog.getByRole("alert")).toContainText(/only has 20 pages/i);
  await expect(dialog.getByRole("button", { name: /^print$/i })).toBeDisabled();

  await dialog.getByLabel(/to page/i).fill("10");

  await expect(dialog.getByRole("alert")).toHaveCount(0);
  const printButton = dialog.getByRole("button", { name: /^print — 6 pages$/i });
  await expect(printButton).toBeEnabled();

  await printButton.click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => printCalls(page)).toBe(1);
});

test("Export's \"Print or save as PDF\" opens the same preview instead of printing directly", async ({
  page,
}) => {
  await body(page).click();
  await page.keyboard.type("Routed through preview");

  await documentAction(page, "Export…");
  await page.getByRole("button", { name: /print or save as pdf/i }).click();

  await expect(previewDialog(page)).toBeVisible();
  expect(await printCalls(page)).toBe(0);
});
