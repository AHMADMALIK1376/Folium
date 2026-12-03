import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const styleBox = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Paragraph style/ });
const h2s = (page: Page) => body(page).locator("h2");

async function openStyles(page: Page) {
  await styleBox(page).click();
  await expect(page.getByRole("group", { name: "Styles" })).toBeVisible();
}

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

const fontOf = (page: Page, i: number) => h2s(page).nth(i).evaluate((el) => getComputedStyle(el).fontFamily);

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("styles"));
  await openNewDocument(page);
});

test("changing Heading 2 changes every H2, in one undo step, and is kept", async ({ page }) => {
  await body(page).click();
  for (const [i, title] of ["Scope", "Timeline", "Pricing"].entries()) {
    await page.keyboard.type(`## ${title}`);
    await page.keyboard.press("Enter");
    await page.keyboard.type(`Body text ${i}.`);
    await page.keyboard.press("Enter");
  }
  await expect(h2s(page)).toHaveCount(3);
  await h2s(page).first().click();
  await expect(styleBox(page)).toHaveAccessibleName("Paragraph style: Heading 2");

  await openStyles(page);
  await page.getByRole("button", { name: "Heading 2 options" }).click();
  await expect(page.getByText("Used by 3 paragraphs")).toBeVisible();
  await page.getByRole("button", { name: "Modify style…" }).click();

  const dialog = page.getByRole("dialog", { name: "Modify style" });
  await expect(dialog).toContainText("Used by 3 paragraphs");
  await dialog.getByRole("combobox", { name: "Font" }).selectOption({ label: "Serif" });
  await dialog.getByRole("spinbutton", { name: "Size (pt)" }).fill("20");
  await expect(dialog.getByTestId("style-preview")).toHaveCSS("font-size", "26.6667px");
  await dialog.getByRole("button", { name: "Save style" }).click();

  // Every H2, not only the one with the caret.
  for (const i of [0, 1, 2]) {
    expect(await fontOf(page, i)).toContain("Georgia");
    await expect(h2s(page).nth(i)).toHaveCSS("font-size", "26.6667px");
  }
  await expect(page.getByText("Heading 2 changed · 3 paragraphs updated")).toBeVisible();
  // The body text is not a heading and did not change.
  expect(await body(page).locator("p").first().evaluate((el) => getComputedStyle(el).fontFamily)).not.toContain("Georgia");

  // One undo step takes it back, and redo puts it back again.
  await h2s(page).first().click();
  await page.keyboard.press("Control+z");
  expect(await fontOf(page, 0)).not.toContain("Georgia");
  expect(await fontOf(page, 2)).not.toContain("Georgia");
  await page.keyboard.press("Control+Shift+z");
  expect(await fontOf(page, 1)).toContain("Georgia");

  // Kept.
  await saved(page);
  await page.reload();
  expect(await fontOf(page, 2)).toContain("Georgia");
});

test("a style is applied from the menu, and the box says which", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Annual report");

  await openStyles(page);
  await page.getByRole("button", { name: "Title", exact: true }).click();

  await expect(body(page).locator('p[data-style="title"]')).toHaveText("Annual report");
  await expect(styleBox(page)).toHaveAccessibleName("Paragraph style: Title");
  await expect(body(page).locator('p[data-style="title"]')).toHaveCSS("font-weight", "700");
});

test("own formatting on top of a style is marked", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Centred");
  await expect(styleBox(page)).toHaveAccessibleName("Paragraph style: Normal");
  await expect(page.getByRole("button", { name: /^Formatting of its own/ })).toHaveCount(0);
  // Centre, from Alignment: Ctrl+Shift+E is Suggest mode now (#63).
  await page.getByRole("button", { name: "Alignment" }).click();
  await page.getByRole("button", { name: "Align centre" }).click();
  // The "+" beside the box: its own formatting, and the way to the inspector.
  await expect(styleBox(page)).toHaveAccessibleName("Paragraph style: Normal");
  await expect(page.getByRole("button", { name: /^Formatting of its own/ })).toBeVisible();
});

test("a new style from the selection", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("A line worth pulling out.");

  await openStyles(page);
  await page.getByRole("button", { name: "New style from selection…" }).click();
  const dialog = page.getByRole("dialog", { name: "New style" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Pull quote");
  await dialog.getByRole("checkbox", { name: "Italic" }).check();
  await dialog.getByRole("button", { name: "Save style" }).click();

  const pulled = body(page).locator('p[data-style="pull-quote"]');
  await expect(pulled).toHaveText("A line worth pulling out.");
  await expect(pulled).toHaveCSS("font-style", "italic");

  await openStyles(page);
  await expect(page.getByRole("button", { name: "Pull quote", exact: true })).toBeVisible();
});
