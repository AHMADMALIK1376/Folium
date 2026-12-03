import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #61 part 2: line spacing, spacing, indents, tab stops and the ruler. */

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const para = (page: Page, text: string) => body(page).locator("p", { hasText: text });
const css = (page: Page, text: string, prop: string) =>
  para(page, text).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

async function usePageView(page: Page) {
  const pageButton = page.getByRole("group", { name: "View" }).getByRole("button", { name: /^Page$/ });
  if ((await pageButton.getAttribute("aria-pressed")) !== "true") await pageButton.click();
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("paragraph"));
  await openNewDocument(page);
});

test("line spacing and paragraph spacing from the toolbar, one undo step each", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("The work runs for twelve weeks.");
  await page.getByRole("button", { name: "Line and paragraph spacing" }).click();
  await page.getByRole("menuitemradio", { name: "1.5" }).click();
  await expect(para(page, "twelve weeks")).toHaveAttribute("style", /line-height: 1.5/);
  expect(parseFloat(await css(page, "twelve weeks", "line-height"))).toBeCloseTo(24, 0);

  await page.getByRole("button", { name: "Line and paragraph spacing" }).click();
  await page.getByRole("menuitem", { name: "Add space before paragraph" }).click();
  await expect(para(page, "twelve weeks")).toHaveAttribute("style", /margin-top: 12pt/);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(para(page, "twelve weeks")).not.toHaveAttribute("style", /margin-top/);
  await expect(para(page, "twelve weeks")).toHaveAttribute("style", /line-height: 1.5/);
});

test("the Paragraph dialog: hanging indent, spacing and a tab stop, kept", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Fees are quoted before work starts.");
  await page.keyboard.press("Control+Alt+p");
  const dialog = page.getByRole("dialog", { name: "Paragraph" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Left", { exact: true }).fill("1");
  await dialog.getByLabel("Special").selectOption("hanging");
  await dialog.getByLabel("By").fill("0.5");
  await dialog.getByLabel("After").fill("6");
  await dialog.getByLabel("Position").fill("2.5");
  await dialog.getByLabel("Alignment").selectOption("decimal");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(dialog.getByRole("list", { name: "Tab stops" })).toContainText("2.5 in");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(dialog).toBeHidden();

  const p = para(page, "Fees are quoted");
  await expect(p).toHaveAttribute("style", /margin-left: 1.5in/);
  await expect(p).toHaveAttribute("style", /text-indent: -0.5in/);
  await expect(p).toHaveAttribute("style", /margin-bottom: 6pt/);
  await expect(p).toHaveAttribute("data-tabs", "2.5:decimal");

  // The style box says the paragraph has formatting of its own.
  await expect(page.getByRole("button", { name: "Formatting of its own: open the Format inspector" })).toBeVisible();

  await saved(page);
  await page.reload();
  await expect(para(page, "Fees are quoted")).toHaveAttribute("style", /margin-left: 1.5in/);
  await expect(para(page, "Fees are quoted")).toHaveAttribute("data-tabs", "2.5:decimal");

  // Reopened, it reads back as Word would show it.
  await para(page, "Fees are quoted").click();
  await page.keyboard.press("Control+Alt+p");
  await expect(page.getByRole("dialog", { name: "Paragraph" }).getByLabel("Left", { exact: true })).toHaveValue("1");
  await expect(page.getByRole("dialog", { name: "Paragraph" }).getByLabel("By")).toHaveValue("0.5");
});

test("Tab: indents at the start, types a tab to the next stop inside a line, and Esc lets it leave", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Import");
  // Home straight after typing can lose a race with page view's own redraw
  // (on main too; not this feature's), so let the page settle first.
  await page.waitForTimeout(400);
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  await expect(para(page, "Import")).toHaveAttribute("style", /margin-left: 0.5in/);
  await page.keyboard.press("Shift+Tab");
  await expect(para(page, "Import")).not.toHaveAttribute("style", /margin-left/);

  // A tab inside the line runs to the next half inch.
  await page.keyboard.press("End");
  await page.keyboard.press("Tab");
  await page.keyboard.type("1–2");
  const tab = body(page).locator(".folium-tab");
  await expect(tab).toHaveCount(1);
  const [tabBox, pBox] = await Promise.all([tab.boundingBox(), para(page, "Import").boundingBox()]);
  const end = tabBox!.x + tabBox!.width - pBox!.x;
  expect(end % 48).toBeLessThan(1.5);

  // Esc, then Tab: focus leaves the document; no tab is typed.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Tab");
  await expect(body(page)).not.toBeFocused();
  await expect(body(page).locator(".folium-tab")).toHaveCount(1);
});

test("the ruler: click for a tab stop, keyboard and drag for indents", async ({ page }) => {
  await usePageView(page);
  await body(page).click();
  await page.keyboard.type("Phase\tWeeks");
  const ruler = page.getByRole("group", { name: "Ruler" });
  await expect(ruler).toBeVisible();

  // Click 2 in from the text's left edge: a left tab there, and the tab follows it.
  const p0 = await para(page, "Phase").boundingBox();
  const r = await ruler.boundingBox();
  await page.mouse.click(p0!.x + 192, r!.y + r!.height / 2);
  await expect(para(page, "Phase")).toHaveAttribute("data-tabs", "2:left");
  const tab = await body(page).locator(".folium-tab").boundingBox();
  expect(Math.abs(tab!.x + tab!.width - (p0!.x + 192))).toBeLessThan(1.5);

  // Keyboard: the left indent, 1/16 in a step.
  const left = page.getByRole("slider", { name: "Left indent" });
  await left.focus();
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await expect(para(page, "Phase")).toHaveAttribute("style", /margin-left: 0.5in/);

  // Drag the first-line marker half an inch right.
  const first = await page.getByRole("slider", { name: "First-line indent" }).boundingBox();
  await page.mouse.move(first!.x + first!.width / 2, first!.y + first!.height / 2);
  await page.mouse.down();
  await page.mouse.move(first!.x + first!.width / 2 + 48, first!.y + first!.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect(para(page, "Phase")).toHaveAttribute("style", /text-indent: 0.5in/);

  // Drag the tab stop off the ruler: gone.
  const stop = await page.getByRole("slider", { name: "Left tab stop" }).boundingBox();
  await page.mouse.move(stop!.x + 5, stop!.y + 5);
  await page.mouse.down();
  await page.mouse.move(stop!.x + 5, stop!.y + 80, { steps: 4 });
  await page.mouse.up();
  await expect(para(page, "Phase")).not.toHaveAttribute("data-tabs", /.+/);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("no ruler; spacing still in the toolbar", async ({ page }) => {
    await body(page).click();
    await page.keyboard.type("Short");
    await expect(page.getByRole("group", { name: "Ruler" })).toHaveCount(0);
    const spacing = page.getByRole("button", { name: "Line and paragraph spacing" });
    await spacing.scrollIntoViewIfNeeded();
    await spacing.click();
    await page.getByRole("menuitemradio", { name: "Double" }).click();
    await expect(para(page, "Short")).toHaveAttribute("style", /line-height: 2/);
  });
});
