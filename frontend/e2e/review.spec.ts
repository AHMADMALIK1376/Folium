import { expect, test, type Browser, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

/** #64: the Review panel. Accept and reject, one at a time and in bulk, each
 *  one undo step; bulk over twenty asks first; clean view. */

const body = (page: Page) => page.getByRole("textbox", { name: /document body/i });
const panel = (page: Page) => page.getByRole("complementary", { name: "Review panel" });
const cards = (page: Page) => panel(page).getByRole("list", { name: "Suggestions" }).getByRole("listitem");
const suggestionMarks = (page: Page) => body(page).locator("[data-suggestion]");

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

/** An owner's document, with suggestions from the owner and from Sam. */
async function reviewScene(browser: Browser) {
  const owner = await (await browser.newContext()).newPage();
  const sam = await (await browser.newContext()).newPage();
  const samEmail = uniqueEmail("sam");
  await signUp(owner, uniqueEmail("owner"));
  await signUp(sam, samEmail);
  await owner.getByRole("button", { name: /new document/i }).click();
  await owner.getByRole("link", { name: /untitled document/i }).click();
  await body(owner).click();
  await owner.keyboard.type("The work runs for twelve weeks from the signed order.");
  await saved(owner);

  await owner.getByRole("button", { name: /^share$/i }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /email/i }).fill(samEmail);
  await dialog.getByRole("combobox", { name: /permission for the new/i }).selectOption("suggest");
  await dialog.getByRole("button", { name: /^share$/i }).click();
  await expect(dialog.getByText(samEmail)).toBeVisible();
  await owner.keyboard.press("Escape");

  // Sam suggests three things.
  await sam.goto(owner.url());
  await selectText(sam, "twelve");
  await sam.keyboard.type("ten");
  await selectText(sam, "signed ");
  await sam.keyboard.press("Backspace");
  await selectText(sam, "order");
  await sam.keyboard.press("ControlOrMeta+b");
  await saved(sam);

  // The owner suggests one.
  await owner.reload();
  await body(owner).click();
  await owner.keyboard.press("Control+Shift+e");
  await owner.keyboard.press("ControlOrMeta+End");
  await owner.keyboard.type(" Soon");
  await owner.keyboard.press("Control+Shift+e");
  await saved(owner);
  return { owner, sam };
}

test("scenario: accept all by one author, then undo", async ({ browser }) => {
  test.slow();
  const { owner, sam } = await reviewScene(browser);

  const review = owner.getByRole("button", { name: /^Review suggestions/ });
  await expect(review).toHaveAccessibleName("Review suggestions (4)");
  await review.click();
  await expect(cards(owner)).toHaveCount(4);
  await expect(cards(owner).first()).toContainText("Replaced “twelve” with “ten”");

  // Filter to Sam, accept all three.
  await panel(owner).getByRole("group", { name: "Filter by author" }).getByRole("button", { name: /^e2e-sam/ }).click();
  await expect(cards(owner)).toHaveCount(3);
  await panel(owner).getByRole("button", { name: /^Accept all by/ }).click();
  await expect(owner.getByText(/Accepted 3 suggestions by/)).toBeVisible();
  await expect(body(owner)).toContainText("The work runs for ten weeks from the order. Soon");
  await expect(suggestionMarks(owner)).toHaveCount(1);
  await expect(review).toHaveAccessibleName("Review suggestions (1)");

  // One undo brings all three back.
  await owner.getByRole("status").filter({ hasText: /Accepted 3/ }).getByRole("button", { name: "Undo" }).click();
  await expect(review).toHaveAccessibleName("Review suggestions (4)");
  // Still filtered to Sam: his three are back.
  await expect(cards(owner)).toHaveCount(3);
  await expect(body(owner).locator('del[data-suggestion="delete"]').first()).toHaveText("twelve");

  // And again, then it is kept.
  await panel(owner).getByRole("button", { name: /^Accept all by/ }).click();
  await saved(owner);
  await owner.reload();
  await expect(body(owner)).toContainText("The work runs for ten weeks from the order. Soon");

  // Sam sees only the owner's, read-only.
  await sam.reload();
  await sam.getByRole("button", { name: /^Review suggestions/ }).click();
  await expect(cards(sam)).toHaveCount(1);
  await expect(cards(sam).first()).toContainText("The owner or an editor accepts or rejects it.");
  await expect(panel(sam).getByRole("button", { name: /^Accept/ })).toHaveCount(0);
});

test("one at a time from the keyboard, reject reverts formatting, and clean view", async ({ browser }) => {
  test.slow();
  const { owner } = await reviewScene(browser);
  await owner.getByRole("button", { name: /^Review suggestions/ }).click();

  // Clean view: as if accepted, marks hidden, nothing changed.
  await panel(owner).getByRole("switch", { name: /Clean view/ }).click();
  await expect(owner.getByRole("button", { name: "Turn off Clean view" })).toBeVisible();
  await expect(body(owner).locator('del[data-suggestion="delete"]').first()).toBeHidden();
  expect(await body(owner).innerText()).toContain("The work runs for ten weeks from the order. Soon");
  await expect(body(owner)).toHaveAttribute("contenteditable", "false");
  await owner.getByRole("button", { name: "Turn off Clean view" }).click();
  await expect(body(owner)).toHaveAttribute("contenteditable", "true");
  await expect(cards(owner)).toHaveCount(4);

  // Keyboard: focus the first, R rejects it; then A accepts the next.
  await cards(owner).first().focus();
  await owner.keyboard.press("r");
  await expect(cards(owner)).toHaveCount(3);
  await expect(body(owner)).toContainText("runs for twelve weeks");
  await expect(cards(owner).first()).toBeFocused();
  await owner.keyboard.press("ArrowDown");
  await expect(cards(owner).nth(1)).toBeFocused();
  // The format: reject puts it back as it was.
  await expect(cards(owner).nth(1)).toContainText("Bold");
  await owner.keyboard.press("r");
  await expect(body(owner).locator("strong")).toHaveCount(0);
  await expect(cards(owner)).toHaveCount(2);

  // Each was its own undo step.
  await body(owner).click();
  await owner.keyboard.press("ControlOrMeta+z");
  await expect(cards(owner)).toHaveCount(3);
  await expect(body(owner).locator("strong")).toHaveCount(1);
});

test("a suggester withdraws their own suggestion", async ({ browser }) => {
  test.slow();
  const { sam } = await reviewScene(browser);
  await sam.reload();
  await sam.getByRole("button", { name: /^Review suggestions/ }).click();
  await expect(cards(sam)).toHaveCount(4);
  await cards(sam).first().getByRole("button", { name: "Withdraw your suggestion" }).click();
  await expect(cards(sam)).toHaveCount(3);
  await expect(body(sam)).toContainText("runs for twelve weeks");
  // The server took it: withdrawing is still only a change to their suggestions.
  await saved(sam);
  await sam.reload();
  await expect(body(sam)).toContainText("runs for twelve weeks");
  // The owner's suggestion has no Withdraw for Sam.
  await sam.getByRole("button", { name: /^Review suggestions/ }).click();
  await expect(cards(sam).filter({ hasText: "Soon" }).getByRole("button", { name: "Withdraw your suggestion" })).toHaveCount(0);
});

test("bulk above twenty asks first", async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("bulk"));
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await body(page).click();
  await page.keyboard.type("a b c d e f g h i j k l m n o p q r s t u v w x y");
  await saved(page);
  await page.keyboard.press("Control+Shift+e");
  // 22 separate suggestions: strike every other letter, one at a time.
  for (const letter of "abcdefghijklmnopqrstuv") {
    await selectText(page, letter);
    await page.keyboard.press("Backspace");
  }
  await page.getByRole("button", { name: /^Review suggestions/ }).click();
  const count = await cards(page).count();
  expect(count).toBeGreaterThan(20);
  await panel(page).getByRole("button", { name: "Reject all" }).click();
  const confirm = page.getByRole("dialog", { name: new RegExp(`Reject ${count} suggestions\\?`) });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancel" }).click();
  await expect(cards(page)).toHaveCount(count);
  await panel(page).getByRole("button", { name: "Reject all" }).click();
  await page.getByRole("dialog").getByRole("button", { name: `Reject ${count}` }).click();
  await expect(cards(page)).toHaveCount(0);
  await expect(panel(page)).toContainText("No suggestions.");
  await expect(body(page)).toContainText("a b c d e f g h i j k l m n o p q r s t u v w x y");
  // One step back.
  await body(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cards(page)).toHaveCount(count);
});
