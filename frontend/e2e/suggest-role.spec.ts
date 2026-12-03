import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #63: the Suggest toggle and chip, and the `suggest` share role, whose
 *  every change is a suggestion. */

const body = (page: Page) => page.getByRole("textbox", { name: /document body/i });
const inserted = (page: Page) => body(page).locator('ins[data-suggestion="insert"]');
const deleted = (page: Page) => body(page).locator('del[data-suggestion="delete"]');
const formatted = (page: Page) => body(page).locator('[data-suggestion="format"]');
const toggle = (page: Page) => page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /Suggest/ });

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

async function selectText(page: Page, word: string) {
  await body(page).focus();
  await page.evaluate((w) => {
    const root = document.querySelector(".ProseMirror")!;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = n.textContent!.indexOf(w);
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i);
        r.setEnd(n, i + w.length);
        getSelection()!.removeAllRanges();
        getSelection()!.addRange(r);
        return;
      }
    }
  }, word);
  await page.waitForTimeout(100);
}

async function pasteText(page: Page, text: string) {
  await page.evaluate((t) => {
    const data = new DataTransfer();
    data.setData("text/plain", t);
    document.querySelector(".ProseMirror")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, text);
}

test("the toggle, Ctrl+Shift+E and the chip, for someone who may edit", async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("toggle"));
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await body(page).click();
  await page.keyboard.type("Fees are quoted before work starts.");

  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await expect(toggle(page)).toHaveText(/Suggesting/);
  await expect(page.getByRole("button", { name: "Turn off Suggesting" })).toBeVisible();

  await page.keyboard.press("End");
  await page.keyboard.type(" Soon.");
  await expect(inserted(page)).toHaveText(" Soon.");

  // Ctrl+Shift+E off; the chip goes with it. And it does not centre the text.
  await page.keyboard.press("Control+Shift+e");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Turn off Suggesting" })).toHaveCount(0);
  await expect(body(page).locator("p").first()).not.toHaveAttribute("style", /text-align/);
  await page.keyboard.press("Control+Shift+e");
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Turn off Suggesting" }).click();
  await expect(toggle(page)).toHaveAttribute("aria-pressed", "false");
});

test("a suggest-role user tries paste, delete and format: all become suggestions", async ({ browser }) => {
  test.slow();
  const ownerCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  const guest = await guestCtx.newPage();
  const guestEmail = uniqueEmail("suggester");
  await signUp(owner, uniqueEmail("owner"));
  await signUp(guest, guestEmail);

  await owner.getByRole("button", { name: /new document/i }).click();
  await owner.getByRole("link", { name: /untitled document/i }).click();
  await body(owner).click();
  await owner.keyboard.type("The work runs for twelve weeks from the signed order.");
  await saved(owner);

  // Share as Can suggest, with what it means said.
  await owner.getByRole("button", { name: /^share$/i }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /email/i }).fill(guestEmail);
  await dialog.getByRole("combobox", { name: /permission for the new/i }).selectOption("suggest");
  await expect(dialog.getByText("Can suggest: Every change is a suggestion you accept or reject.")).toBeVisible();
  await dialog.getByRole("button", { name: /^share$/i }).click();
  await expect(dialog.getByText(guestEmail)).toBeVisible();
  await owner.keyboard.press("Escape");

  await guest.goto(owner.url());
  await expect(body(guest)).toContainText("twelve weeks");

  // Always suggesting, and cannot turn it off.
  await expect(toggle(guest)).toHaveAttribute("aria-pressed", "true");
  await expect(toggle(guest)).toHaveAccessibleName(/Suggesting only/);
  await expect(guest.getByText("Suggesting only")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Turn off Suggesting" })).toHaveCount(0);
  await expect(toggle(guest)).toHaveAttribute("aria-disabled", "true");
  await body(guest).click();
  await guest.keyboard.press("Control+Shift+e");
  await expect(toggle(guest)).toHaveAttribute("aria-pressed", "true");
  // The title, layout and the like are the editors'.
  await expect(guest.getByRole("textbox", { name: "Document title" })).toHaveCount(0);
  await expect(guest.getByRole("button", { name: "Layout" })).toHaveCount(0);

  // Delete.
  await selectText(guest, "twelve");
  await guest.keyboard.press("Backspace");
  await expect(deleted(guest)).toHaveText("twelve");
  // Paste.
  await selectText(guest, "order");
  await guest.keyboard.press("ArrowRight");
  await pasteText(guest, " and the deposit");
  await expect(inserted(guest).filter({ hasText: "and the deposit" })).toHaveCount(1);
  // Format.
  await selectText(guest, "weeks");
  await guest.keyboard.press("ControlOrMeta+b");
  await expect(formatted(guest)).toHaveText("weeks");
  // A new paragraph cannot be suggested yet: refused, and said.
  await guest.keyboard.press("End");
  await guest.keyboard.press("Enter");
  await expect(body(guest).locator("p")).toHaveCount(1);
  await expect(guest.getByText(/New paragraphs, lists and headings can't be suggested yet/)).toBeVisible();

  // Saved — the server accepted it as suggestions only — and the owner sees them.
  await saved(guest);
  await owner.reload();
  await expect(deleted(owner)).toHaveText("twelve");
  await expect(inserted(owner).filter({ hasText: "and the deposit" })).toHaveCount(1);
  await expect(formatted(owner)).toHaveText("weeks");

  await ownerCtx.close();
  await guestCtx.close();
});
