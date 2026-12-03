import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const panel = (page: Page) => page.getByRole("complementary", { name: "Format panel" });
const rows = (page: Page) => panel(page).getByRole("region", { name: "On top of the style" }).getByRole("listitem");
const chip = (page: Page) => page.getByRole("button", { name: "Formatting of its own: open the Format inspector" });

/** A Heading 2 in carmine at 18pt, centred: three overrides. */
async function threeOverrides(page: Page) {
  await body(page).click();
  await page.keyboard.type("## Phase one");
  // Until the size is on the text: a choice made while the toolbar is still
  // catching up with the new selection can land nowhere.
  await expect(async () => {
    await body(page).locator("h2", { hasText: "Phase one" }).click();
    // Home straight after a click or typing can lose a race with page view's
    // own redraw (it puts the caret back), so let it settle first.
    await page.waitForTimeout(400);
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+End");
    await page.getByRole("combobox", { name: "Font size" }).selectOption("18");
    await expect(body(page).locator("h2", { hasText: "Phase one" }).locator("span").first()).toHaveCSS("font-size", "24px", { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await page.getByRole("button", { name: "Text colour" }).click();
  await page.getByRole("group", { name: "Text colour" }).getByRole("button", { name: "Carmine" }).click();
  await body(page).locator("h2", { hasText: "Phase one" }).click();
  // Centre, from Alignment: Ctrl+Shift+E is Suggest mode now (#63).
  await page.getByRole("button", { name: "Alignment" }).click();
  await page.getByRole("button", { name: "Align centre" }).click();
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("inspector"));
  await openNewDocument(page);
});

test("three overrides, reset one at a time", async ({ page }) => {
  await threeOverrides(page);

  // The "+" beside the style box says there is formatting of its own, and opens the inspector.
  await chip(page).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText("“Phase one” · 1 paragraph");
  await expect(panel(page)).toContainText("Heading 2");
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).nth(0)).toContainText("Colour");
  await expect(rows(page).nth(1)).toContainText("Size · 18pt");
  await expect(rows(page).nth(2)).toContainText("Alignment · Centre");

  await panel(page).getByRole("button", { name: "Reset colour" }).click();
  await expect(rows(page)).toHaveCount(2);
  await panel(page).getByRole("button", { name: "Reset alignment" }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(body(page).locator("h2")).toHaveCSS("text-align", "start");
  await panel(page).getByRole("button", { name: "Reset size" }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(panel(page)).toContainText("Nothing. This text looks exactly as Heading 2 says.");
  await expect(chip(page)).toHaveCount(0);
  await expect(body(page).locator("h2")).toHaveText("Phase one");
});

test("the inspector follows the selection", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Plain body text");
  await page.keyboard.press("Enter");
  await threeOverrides(page);
  await body(page).getByText("Plain body text").click();

  await page.keyboard.press("Control+Alt+i");
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText("“Plain body text”");
  await expect(panel(page)).toContainText("Normal");
  await expect(rows(page)).toHaveCount(0);

  await body(page).locator("h2", { hasText: "Phase one" }).click();
  await expect(panel(page)).toContainText("“Phase one”");
  await expect(rows(page)).toHaveCount(3);

  await page.keyboard.press("Control+Alt+i");
  await expect(panel(page)).toHaveCount(0);
});

test("update the style to match the selection", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("## Phase two");
  await page.keyboard.press("Enter");
  await threeOverrides(page);

  await chip(page).click();
  await panel(page).getByRole("button", { name: "Update Heading 2 to match" }).click();

  // Both H2s now take the size and colour from the style...
  const other = body(page).locator("h2", { hasText: "Phase two" });
  await expect(other).toHaveCSS("font-size", "24px");
  // ...and this one no longer has them on top; alignment, which a style here
  // does not set, stays.
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText("Alignment");
  await expect(page.getByText(/Heading 2 updated to match/)).toBeVisible();
});
