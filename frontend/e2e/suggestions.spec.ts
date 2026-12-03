import { expect, test, type Browser, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { documentAction } from "./support/editor";

/** #62: suggestions are marks in the document, so they survive reload,
 *  version restore and collaboration. */

const body = (page: Page) => page.getByRole("textbox", { name: /document body/i });
const inserted = (page: Page) => body(page).locator('ins[data-suggestion="insert"]');
const deleted = (page: Page) => body(page).locator('del[data-suggestion="delete"]');
const formatted = (page: Page) => body(page).locator('[data-suggestion="format"]');

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

async function newDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

async function startSuggesting(page: Page) {
  await documentAction(page, "Suggest changes");
  await expect(page.getByRole("button", { name: "Turn off Suggesting" })).toBeVisible();
}

/** Selects `word` in the document, as a drag across it would. */
async function selectWord(page: Page, word: string) {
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
        const sel = getSelection()!;
        sel.removeAllRanges();
        sel.addRange(r);
        return;
      }
    }
  }, word);
  await page.waitForTimeout(100);
}

async function shareWith(page: Page, email: string) {
  await page.getByRole("button", { name: /^share$/i }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /email/i }).fill(email);
  await dialog.getByRole("combobox", { name: /permission for the new/i }).selectOption("edit");
  await dialog.getByRole("button", { name: /^share$/i }).click();
  await expect(dialog.getByText(email)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
}

test("suggest an insertion, a deletion and a format; reload keeps them all", async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("suggest"));
  await newDocument(page);
  await body(page).click();
  await page.keyboard.type("The work runs for twelve weeks from the signed order.");
  await saved(page);

  await startSuggesting(page);

  // Typing over a word: the old word struck, the new one underlined.
  await selectWord(page, "twelve");
  await page.keyboard.type("ten");
  await expect(deleted(page)).toHaveText("twelve");
  await expect(inserted(page)).toHaveText("ten");
  await expect(inserted(page)).toHaveAttribute("title", /^Inserted by /);

  // Backspace strikes rather than removes.
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await expect(deleted(page).last()).toHaveText(".");
  await expect(body(page)).toContainText("signed order.");

  // A format change is recorded, with what it replaced.
  await selectWord(page, "weeks");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(formatted(page)).toHaveText("weeks");
  await expect(formatted(page)).toHaveAttribute("data-added", /bold/);

  // The margin bar beside the paragraph.
  await expect(body(page).locator("p.folium-has-suggestion")).toHaveCount(1);

  await saved(page);
  await page.reload();
  await expect(deleted(page).first()).toHaveText("twelve");
  await expect(inserted(page)).toHaveText("ten");
  await expect(formatted(page)).toHaveText("weeks");
  // The mode itself is per visit, and off again: no hidden modes.
  await expect(page.getByRole("button", { name: "Turn off Suggesting" })).toHaveCount(0);

  // Off: a plain edit is plain.
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Plain");
  await expect(inserted(page)).toHaveCount(1);
});

test("suggestions survive a version restore", async ({ browser }) => {
  test.slow();
  const ownerContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const guest = await guestContext.newPage();
  const guestEmail = uniqueEmail("guest");
  await signUp(owner, uniqueEmail("owner"));
  await signUp(guest, guestEmail);

  await newDocument(owner);
  await body(owner).click();
  await owner.keyboard.type("Fees are quoted before work starts.");
  await saved(owner);
  await startSuggesting(owner);
  await selectWord(owner, "quoted");
  await owner.keyboard.type("agreed");
  await expect(inserted(owner)).toHaveText("agreed");
  await saved(owner);
  await shareWith(owner, guestEmail);

  // Another author's edit snapshots the owner's version.
  await guest.goto("/dashboard");
  await guest.getByRole("link", { name: /untitled document/i }).click();
  await body(guest).click();
  await guest.keyboard.press("ControlOrMeta+a");
  await guest.keyboard.type("Replaced by the collaborator");
  await saved(guest);

  await owner.reload();
  await expect(body(owner)).toContainText("Replaced by the collaborator");
  await owner.getByRole("button", { name: /history/i }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("list", { name: /earlier versions/i }).getByRole("button").first().click();
  await dialog.getByRole("button", { name: /^restore$/i }).click();
  await expect(dialog).toBeHidden();
  await expect(inserted(owner)).toHaveText("agreed");
  await expect(deleted(owner)).toHaveText("quoted");
  await saved(owner);
  await owner.reload();
  await expect(inserted(owner)).toHaveText("agreed");

  await ownerContext.close();
  await guestContext.close();
});

const COLLAB = Boolean(process.env.Y_SWEET_CONNECTION_STRING);

test.describe("with collaboration", () => {
  test.skip(!COLLAB, "Set Y_SWEET_CONNECTION_STRING and run `y-sweet serve` to exercise collaboration");

  async function twoEditors(browser: Browser) {
    const a = await (await browser.newContext()).newPage();
    const b = await (await browser.newContext()).newPage();
    const bEmail = uniqueEmail("sugg-b");
    await signUp(a, uniqueEmail("sugg-a"));
    await signUp(b, bEmail);
    await newDocument(a);
    await body(a).click();
    await a.keyboard.type("Alpha line.");
    await a.keyboard.press("Enter");
    await a.keyboard.type("Beta line.");
    await saved(a);
    await shareWith(a, bEmail);
    await b.goto(a.url());
    await expect(body(b)).toContainText("Beta line.");
    return { a, b };
  }

  test("two browsers suggesting at once; reload both", async ({ browser }) => {
    test.slow();
    const { a, b } = await twoEditors(browser);
    await startSuggesting(a);
    await startSuggesting(b);

    // At once: A in the first paragraph, B in the second.
    await body(a).getByText("Alpha line.").click();
    await a.keyboard.press("End");
    await body(b).getByText("Beta line.").click();
    await b.keyboard.press("End");
    await Promise.all([a.keyboard.type(" from A"), b.keyboard.type(" from B")]);

    // Each sees both, with the right author.
    for (const page of [a, b]) {
      await expect(inserted(page).filter({ hasText: "from A" })).toHaveCount(1);
      await expect(inserted(page).filter({ hasText: "from B" })).toHaveCount(1);
    }
    const authorOf = (page: Page, text: string) => inserted(page).filter({ hasText: text }).getAttribute("data-author");
    expect(await authorOf(b, "from A")).toBe(await authorOf(a, "from A"));
    expect(await authorOf(a, "from A")).not.toBe(await authorOf(a, "from B"));

    // B strikes part of A's suggestion: A's insert stays, struck by B.
    await selectWord(b, "from A");
    await b.keyboard.press("Backspace");
    await expect(deleted(a).filter({ hasText: "from A" })).toHaveCount(1);

    await Promise.all([saved(a), saved(b)]);
    await Promise.all([a.reload(), b.reload()]);
    for (const page of [a, b]) {
      await expect(inserted(page).filter({ hasText: "from A" })).toHaveCount(1);
      await expect(inserted(page).filter({ hasText: "from B" })).toHaveCount(1);
      await expect(deleted(page).filter({ hasText: "from A" })).toHaveCount(1);
    }
  });
});
