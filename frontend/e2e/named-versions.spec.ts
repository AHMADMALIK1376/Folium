import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #65: named versions, restore and restore back, and Review applied. */

const body = (page: Page) => page.getByRole("textbox", { name: /document body/i });
const historyDialog = (page: Page) => page.getByRole("dialog", { name: "Version history" });
const list = (page: Page) => historyDialog(page).getByRole("list", { name: /earlier versions/i });

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

async function openHistory(page: Page) {
  await page.getByRole("button", { name: "Version history" }).click();
  await expect(historyDialog(page)).toBeVisible();
}

async function replaceText(page: Page, text: string) {
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
  await saved(page);
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("versions"));
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
});

test("scenario: name a version, restore it, restore back", async ({ page }) => {
  await replaceText(page, "The proposal as sent to Acme.");

  await openHistory(page);
  await historyDialog(page).getByRole("button", { name: /Name current version/ }).click();
  await historyDialog(page).getByRole("textbox", { name: "Name for the current version" }).fill("Sent to Acme");
  await page.keyboard.press("Enter");
  await expect(list(page).getByText("Sent to Acme", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");

  await replaceText(page, "Rewritten after the call.");

  // Restore the named version.
  await openHistory(page);
  await list(page).getByRole("button", { name: /Sent to Acme/ }).click();
  await expect(historyDialog(page)).toContainText("Restoring keeps every version");
  await historyDialog(page).getByRole("button", { name: /^restore$/i }).click();
  await expect(body(page)).toHaveText("The proposal as sent to Acme.");
  const toast = page.getByRole("status").filter({ hasText: /Restored “Sent to Acme”/ });
  await expect(toast).toBeVisible();

  // Restore back.
  await toast.getByRole("button", { name: "Restore back" }).click();
  await expect(body(page)).toHaveText("Rewritten after the call.");

  // Nothing was lost: the named version, and what each restore replaced.
  await openHistory(page);
  await expect(list(page).getByText("Sent to Acme", { exact: true })).toBeVisible();
  await expect(list(page).getByText(/Before restoring “Sent to Acme”/)).toBeVisible();
  await historyDialog(page).getByRole("button", { name: "Named only" }).click();
  await expect(list(page).getByRole("button")).toHaveCount(1);

  // Rename, then remove the name.
  await list(page).getByRole("button", { name: /Sent to Acme/ }).click();
  await historyDialog(page).getByRole("button", { name: "Rename" }).click();
  await historyDialog(page).getByRole("textbox", { name: "Version name" }).fill("Sent to Acme, final");
  await page.keyboard.press("Enter");
  await expect(list(page).getByText("Sent to Acme, final", { exact: true })).toBeVisible();
  await historyDialog(page).getByRole("button", { name: "Remove name" }).click();
  await expect(list(page).getByRole("button")).toHaveCount(0);
});

test("applying a review keeps the text before and after as versions", async ({ page }) => {
  await replaceText(page, "Fees are quoted before work starts.");
  await body(page).click();
  await page.keyboard.press("Control+Shift+e");
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" In writing.");
  await page.keyboard.press("Control+Shift+e");
  await saved(page);

  await page.getByRole("button", { name: /^Review suggestions/ }).click();
  await page.getByRole("complementary", { name: "Review panel" }).getByRole("button", { name: "Accept all" }).click();
  await saved(page);

  await openHistory(page);
  await expect(list(page).getByText("Review applied")).toBeVisible();
  await expect(list(page).getByText(/1 accepted/)).toBeVisible();
  await expect(list(page).getByText(/Before a review/)).toBeVisible();
  // The review version holds the reviewed text.
  await list(page).getByRole("button", { name: /Review applied/ }).click();
  await expect(historyDialog(page)).toContainText("Fees are quoted before work starts. In writing.");
});
