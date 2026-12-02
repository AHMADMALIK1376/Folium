import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { documentAction, tool } from "./support/editor";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const indicator = (page: Page) => page.getByTestId("page-indicator");
const pageEdges = (page: Page) => page.locator(".folium-page-break");
const manualBreaks = (page: Page) => page.locator(".folium-manual-break");

/** Top of a paragraph, by its text, in page coordinates. */
async function topOf(page: Page, text: string) {
  return (await body(page).locator("p", { hasText: text }).boundingBox())!.y;
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("pages"));
  await openNewDocument(page);
});

test("a manual page break always starts a new page, and deleting it joins them again", async ({
  page,
}) => {
  await body(page).click();
  await page.keyboard.type("On the first page");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("On the second page");

  await expect(indicator(page)).toHaveText("Page 2 of 2");
  await expect(manualBreaks(page)).toHaveCount(1);
  await expect(pageEdges(page)).toHaveCount(1);

  // Not merely the next line: a whole sheet further down, past the gap. A4 is
  // about 1123px tall; the second line sits at least most of a page lower.
  const gap = (await topOf(page, "On the second page")) - (await topOf(page, "On the first page"));
  expect(gap).toBeGreaterThan(900);

  await page.screenshot({ path: "test-results/page-view/manual-break.png", fullPage: true });

  // Backspace at the start of the second page takes the break out.
  await page.keyboard.press("Home");
  await page.keyboard.press("Backspace");

  await expect(manualBreaks(page)).toHaveCount(0);
  await expect(indicator(page)).toHaveText("Page 1 of 1");
  await expect(pageEdges(page)).toHaveCount(0);
});

test("Insert › Page break does the same", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Cover");
  await (await tool(page, "Page break")).click();
  await page.keyboard.type("Contents");

  await expect(indicator(page)).toHaveText("Page 2 of 2");
});

test("long text runs onto new pages by itself", async ({ page }) => {
  await body(page).click();
  const sentence = "Every paragraph here is long enough to wrap over several lines of the page. ";
  for (let i = 0; i < 30; i++) {
    await page.keyboard.insertText(sentence.repeat(3));
    await page.keyboard.press("Enter");
  }

  await expect(indicator(page)).toHaveText(/^Page (\d+) of \1$/);
  await expect(indicator(page)).not.toHaveText("Page 1 of 1");
  expect(await pageEdges(page).count()).toBeGreaterThanOrEqual(1);

  // No line is drawn in the gap between sheets: every page edge sits where
  // the text pauses, so each line is wholly above or below each edge.
  const edges = await pageEdges(page).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }),
  );
  const lines = await body(page).evaluate((root) => {
    const range = document.createRange();
    const out: { top: number; bottom: number }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) out.push({ top: r.top, bottom: r.bottom });
    }
    return out;
  });
  for (const line of lines) {
    for (const edge of edges) {
      expect(line.bottom <= edge.top + 1 || line.top >= edge.bottom - 1).toBe(true);
    }
  }

  await page.screenshot({ path: "test-results/page-view/flowing.png", fullPage: true });
});

test("switching view keeps the caret where it was, and is remembered", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Alpha");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Beta");

  await page.getByRole("button", { name: "Continuous" }).click();

  await expect(page.getByRole("button", { name: "Continuous" })).toHaveAttribute("aria-pressed", "true");
  await expect(indicator(page)).toHaveCount(0);
  await expect(pageEdges(page)).toHaveCount(0);
  // The manual break is still shown: it is part of the document.
  await expect(manualBreaks(page)).toHaveCount(1);

  await page.keyboard.type("!");
  await expect(body(page).locator("p", { hasText: "Beta!" })).toBeVisible();

  // Saved before reloading, or the reload can come back without the break.
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
  await page.reload();
  await expect(page.getByRole("button", { name: "Continuous" })).toHaveAttribute("aria-pressed", "true");

  // And back, from the More menu this time.
  await documentAction(page, "Page view");
  await expect(page.getByRole("button", { name: "Page" , exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(indicator(page)).toHaveText(/^Page \d of 2$/);
});

test("switching view does not move the caret on the screen", async ({ page }) => {
  await body(page).click();
  for (let i = 0; i < 60; i++) {
    await page.keyboard.insertText(`Line ${i} of a document long enough to need several pages to hold it all.`);
    await page.keyboard.press("Enter");
  }
  // Somewhere in the middle, with pages above it and below it.
  const target = body(page).locator("p", { hasText: /^Line 35 / });
  await target.click();
  const before = (await target.boundingBox())!.y;

  await page.getByRole("button", { name: "Continuous" }).click();
  await expect(pageEdges(page)).toHaveCount(0);
  await page.waitForTimeout(200);
  const after = (await target.boundingBox())!.y;

  // Several page gaps above it vanished; the caret's line did not move.
  expect(Math.abs(after - before)).toBeLessThan(30);

  // And back: the gaps return above it, and it still does not move.
  await page.getByRole("button", { name: "Page", exact: true }).click();
  await expect(pageEdges(page).first()).toBeAttached();
  await page.waitForTimeout(300);
  const back = (await target.boundingBox())!.y;
  expect(Math.abs(back - before)).toBeLessThan(30);
});

test("printing gives the pages on screen, manual breaks included", async ({ page }) => {
  await body(page).click();
  await page.keyboard.type("Cover page");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Second page");
  await page.keyboard.press("Control+Enter");
  await page.keyboard.type("Third page");
  await expect(indicator(page)).toHaveText("Page 3 of 3");

  const pdf = await page.pdf({ preferCSSPageSize: true });
  // One /Type /Page object per page in the file.
  const pages = pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? [];
  expect(pages).toHaveLength(3);
});
