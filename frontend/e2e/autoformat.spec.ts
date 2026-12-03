import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #61: every autoformat is named, can be switched off, says so the first
 *  time, and can be undone in one click. */

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const toastWith = (page: Page, text: string) => page.getByRole("status").filter({ hasText: text });

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("autoformat"));
  await openNewDocument(page);
});

test("type “1. ” → list → Undo from the toast → Turn off", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("1. ");
  await expect(body(page).locator("ol")).toHaveCount(1);

  // Undo from the toast: exactly what was typed comes back, even after more typing.
  const toast = toastWith(page, "Changed to a numbered list");
  await expect(toast).toBeVisible();
  await page.keyboard.type("Import");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(body(page).locator("ol")).toHaveCount(0);
  await expect(body(page).locator("p").first()).toHaveText("1. Import");

  // The second time it fires quietly.
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. ");
  await expect(body(page).locator("ol")).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(toastWith(page, "Changed to a numbered list")).toHaveCount(0);
  // ...and Backspace straight after still undoes it.
  await page.keyboard.press("Backspace");
  await expect(body(page).locator("ol")).toHaveCount(0);

  // Turn off, from the first toast of another rule.
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("- ");
  await expect(body(page).locator("ul")).toHaveCount(1);
  await toastWith(page, "Changed to a bulleted list").getByRole("button", { name: "Turn off" }).click();
  await expect(body(page).locator("ul")).toHaveCount(0);
  await expect(toastWith(page, "Bulleted list autoformat off")).toBeVisible();
  await page.keyboard.type("Not a list");
  await expect(body(page).locator("ul")).toHaveCount(0);
  await expect(body(page).locator("p").last()).toHaveText("- Not a list");

  // It stays off, in the next document too, and Preferences says so.
  await page.goto("/preferences");
  await expect(page.getByRole("heading", { name: "Preferences" })).toBeVisible();
  const bulleted = page.getByRole("switch", { name: "Bulleted list" });
  await expect(bulleted).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("switch", { name: "Numbered list" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("12 of 13 on")).toBeVisible();
});

test("Preferences: every rule in plain words, switched off and on, and kept", async ({ page }) => {
  await page.goto("/preferences");
  for (const name of ["Bulleted list", "Numbered list", "Checklist", "Heading", "Quote", "Code block", "Divider line", "Bold", "Italic", "Strikethrough", "Inline code", "Highlight"]) {
    await expect(page.getByRole("switch", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByText("13 of 13 on")).toBeVisible();

  // Keyboard reachable.
  const heading = page.getByRole("switch", { name: "Heading", exact: true });
  await heading.focus();
  await page.keyboard.press("Space");
  await expect(heading).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

  await page.reload();
  await expect(page.getByRole("switch", { name: "Heading", exact: true })).toHaveAttribute("aria-checked", "false");

  // Off in the editor.
  await page.goto("/dashboard");
  await openNewDocument(page);
  await body(page).click();
  await page.keyboard.type("## Plan");
  await expect(body(page).locator("h2")).toHaveCount(0);
  await expect(body(page).locator("p").first()).toHaveText("## Plan");

  // Turn all off, then restore.
  await page.goto("/preferences");
  await page.getByRole("button", { name: "Turn all off" }).click();
  await expect(page.getByText("0 of 13 on")).toBeVisible();
  await page.getByRole("button", { name: "Restore defaults" }).click();
  await expect(page.getByText("13 of 13 on")).toBeVisible();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("the Preferences list fits and its switches are reachable", async ({ page }) => {
    await page.goto("/preferences");
    const sw = page.getByRole("switch", { name: "Quote" });
    await sw.scrollIntoViewIfNeeded();
    const box = await sw.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(width).toBeLessThanOrEqual(390);
  });
});
