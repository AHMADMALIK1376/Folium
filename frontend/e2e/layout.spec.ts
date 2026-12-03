import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const panel = (page: Page) => page.getByRole("complementary", { name: "Layout panel" });
const size = (page: Page) => panel(page).getByRole("combobox", { name: "Page size" });
const sheetWidth = async (page: Page) => (await page.locator(".folium-page").boundingBox())!.width;

/** Opens the panel if it is not open: the choice is remembered per browser. */
async function openLayout(page: Page) {
  const toggle = page.getByRole("button", { name: "Layout", exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
  await expect(panel(page)).toBeVisible();
}

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

/** Twenty pages, by nineteen manual breaks. */
async function twentyPages(page: Page) {
  await body(page).click();
  for (let i = 1; i <= 20; i++) {
    await page.keyboard.type(`Page ${i}`);
    if (i < 20) await page.keyboard.press("Control+Enter");
  }
  await expect(page.getByTestId("page-indicator")).toHaveText("Page 20 of 20");
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("layout"));
  await openNewDocument(page);
});

test("A4 to Letter on a twenty-page document, and undo", async ({ page }) => {
  await twentyPages(page);
  const a4 = await sheetWidth(page);

  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page)).toContainText("Applies to the whole document");
  await size(page).selectOption("letter");

  // Letter is 8.5in to A4's 8.27in: wider by about 22px. Every page follows.
  await expect.poll(() => sheetWidth(page)).toBeGreaterThan(a4 + 15);
  await expect(page.getByText("Paper changed to Letter · Portrait")).toBeVisible();
  await expect(page.getByTestId("page-indicator")).toHaveText(/of 20$/);

  // Ctrl+Z in the document takes it back, in one step.
  await body(page).click();
  await page.keyboard.press("Control+z");
  await expect(size(page)).toHaveValue("a4");
  await expect.poll(() => sheetWidth(page)).toBeLessThan(a4 + 2);
  // And the text is untouched: the undo was the paper, nothing else.
  await expect(body(page)).toContainText("Page 20");

  // The undo was saved, as any change is.
  await saved(page);
  await page.reload();
  await openLayout(page);
  await expect(size(page)).toHaveValue("a4");
});

test("each change is one undo step", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Some text");

  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await size(page).selectOption("letter");
  await panel(page).getByRole("group", { name: "Margin presets" }).getByRole("button", { name: /^Narrow/ }).click();
  await expect(page.getByRole("button", { name: "Layout", exact: true })).toHaveText(/Letter · Narrow/);

  await body(page).click();
  await page.keyboard.press("Control+z");
  // The margins went back; the paper did not.
  await expect(page.getByRole("button", { name: "Layout", exact: true })).toHaveText(/Letter · Normal/);
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("button", { name: "Layout", exact: true })).toHaveText(/A4 · Normal/);
  // And then the typing, as usual.
  await page.keyboard.press("Control+z");
  await expect(body(page)).not.toContainText("Some text");
});

test("the toast's Undo takes back a change of paper", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Hello");
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await panel(page).getByRole("button", { name: "Landscape" }).click();

  const toast = page.getByText(/Paper changed to/).locator("..");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(panel(page).getByRole("button", { name: "Portrait" })).toHaveAttribute("aria-pressed", "true");
});

test("sections from the panel: insert, go to, remove", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Report");
  await page.getByRole("button", { name: "Layout", exact: true }).click();
  await panel(page).getByRole("button", { name: "Insert section break" }).click();
  await page.keyboard.type("Appendix");

  const sections = panel(page).getByRole("region", { name: "Sections" }).getByRole("listitem");
  await expect(sections).toHaveCount(2);
  await expect(panel(page).getByRole("combobox", { name: "Applies to" })).toHaveValue("1");
  await page.screenshot({ path: "test-results/layout/panel.png" });

  await panel(page).getByRole("button", { name: "Remove this break" }).click();
  await expect(sections).toHaveCount(0);
  await expect(panel(page)).toContainText("The whole document is one section");
  await expect(body(page)).toContainText("Appendix");
});
