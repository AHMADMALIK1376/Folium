import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #60: numbered lists continue or restart only when asked, pasting never
 *  renumbers, and headings can be numbered 1 / 1.1 / 1.1.1. */

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const lists = (page: Page) => body(page).locator("ol");
const chip = (page: Page) => page.getByRole("button", { name: /^List numbering:/ });
const menu = (page: Page) => page.getByRole("menu", { name: "Numbering" });
const startOf = (page: Page, i: number) =>
  lists(page)
    .nth(i)
    .evaluate((el) => (el as HTMLOListElement).start);

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

/** A paste, as the browser delivers one: HTML on the clipboard event. */
async function pasteHtml(page: Page, html: string) {
  await page.evaluate((markup) => {
    const data = new DataTransfer();
    data.setData("text/html", markup);
    data.setData("text/plain", "");
    const target = document.querySelector(".ProseMirror")!;
    target.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, html);
}

/** Two numbered lists with a paragraph and an empty line between them. */
async function twoLists(page: Page) {
  await body(page).click();
  await page.keyboard.type("1. Import contracts");
  for (const t of ["Train each team", "Set the review rules"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.type(t);
  }
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Then, once Acme signs off:");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("1. Connect the sign-in");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Archive the old drive");
  await expect(lists(page)).toHaveCount(2);
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("numbering"));
  await openNewDocument(page);
});

test("paste a list between two lists, then restart it at 5: nothing else renumbers", async ({ page }) => {
  await twoLists(page);

  // Nothing continues until asked; the chip says so.
  await expect(chip(page)).toHaveAccessibleName("List numbering: Restarts · 1");
  expect(await startOf(page, 1)).toBe(1);

  await chip(page).click();
  await menu(page).getByRole("menuitemradio", { name: /Continue numbering/ }).click();
  await expect(chip(page)).toHaveAccessibleName("List numbering: Continues · 4");
  expect(await startOf(page, 1)).toBe(4);

  // One undo step, and back.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(chip(page)).toHaveAccessibleName("List numbering: Restarts · 1");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(chip(page)).toHaveAccessibleName("List numbering: Continues · 4");

  // Paste a three-item list into the empty line between the two.
  await body(page).locator("p", { hasText: "Then, once Acme" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await pasteHtml(page, "<ol><li><p>Pasted one</p></li><li><p>Pasted two</p></li><li><p>Pasted three</p></li></ol>");
  await expect(lists(page)).toHaveCount(3);
  await expect(page.getByText("Pasted list kept its own numbers (1–3)")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue from 3" })).toBeVisible();

  // The paste kept its numbers, and the list below still continues the first.
  expect(await startOf(page, 0)).toBe(1);
  expect(await startOf(page, 1)).toBe(1);
  expect(await startOf(page, 2)).toBe(4);

  // Restart the pasted list at 5, from the keyboard.
  await body(page).getByText("Pasted two").click();
  await page.keyboard.press("Alt+Shift+N");
  await expect(menu(page)).toBeVisible();
  await expect(menu(page).getByRole("menuitemradio").first()).toBeFocused();
  await menu(page).getByRole("spinbutton", { name: /Start at/ }).fill("5");
  await menu(page).getByRole("button", { name: "Set" }).click();
  await expect(menu(page)).toBeHidden();

  expect(await startOf(page, 1)).toBe(5);
  expect(await startOf(page, 2)).toBe(4);
  await expect(lists(page).nth(1).locator("li")).toHaveCount(3);

  // Kept.
  await saved(page);
  await page.reload();
  await expect(lists(page)).toHaveCount(3);
  expect(await startOf(page, 0)).toBe(1);
  expect(await startOf(page, 1)).toBe(5);
  expect(await startOf(page, 2)).toBe(4);
});

test("the chip shows only where there is a list above to continue", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("1. Only list");
  await expect(lists(page)).toHaveCount(1);
  await expect(chip(page)).toHaveCount(0);

  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Plain text");
  await expect(chip(page)).toHaveCount(0);

  await page.keyboard.press("Enter");
  await page.keyboard.type("1. Second list");
  await expect(chip(page)).toBeVisible();
  // Escape closes the menu and changes nothing.
  await page.keyboard.press("Alt+Shift+N");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeHidden();
  expect(await startOf(page, 1)).toBe(1);
});

test("headings numbered 1 / 1.1 / 1.1.1, in the outline too", async ({ page }) => {
  await body(page).click();
  for (const line of ["# Scope of work", "## Phase one", "### Import", "## Phase two", "# Timeline"]) {
    await page.keyboard.type(`${line}`);
    await page.keyboard.press("Enter");
  }
  await page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Paragraph style/ }).click();
  const toggle = page.getByRole("switch", { name: /Number headings/ });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");

  const before = (sel: string) =>
    body(page)
      .locator(sel)
      .first()
      .evaluate((el) => getComputedStyle(el, "::before").content);
  expect(await before("h1")).toContain("counter(folium-h1)");
  expect(await before("h3")).toContain("counter(folium-h3)");

  const outline = page.getByRole("navigation", { name: "Document outline" });
  for (const n of ["1Scope of work", "1.1Phase one", "1.1.1Import", "1.2Phase two", "2Timeline"]) {
    await expect(outline).toContainText(n);
  }

  // Kept, and one undo step away from off.
  await saved(page);
  await page.reload();
  await expect(page.getByRole("navigation", { name: "Document outline" })).toContainText("1.1.1Import");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 800 } });

  test("the numbering menu opens as a sheet from the bottom", async ({ page }) => {
    await twoLists(page);
    await chip(page).click();
    const box = await menu(page).boundingBox();
    expect(box).not.toBeNull();
    expect(Math.round(box!.y + box!.height)).toBe(800);
    expect(Math.round(box!.width)).toBe(390);
  });
});
