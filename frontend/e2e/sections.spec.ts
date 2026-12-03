import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { tool } from "./support/editor";

async function openNewDocument(page: Page) {
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);
}

const body = (page: Page) => page.getByRole("textbox", { name: "Document body" });
const para = (page: Page, text: string) => body(page).locator("p", { hasText: text });
const widthOf = async (page: Page, text: string) => (await para(page, text).boundingBox())!.width;

/** Opens the Layout panel, if it is not open already. */
async function pageSetup(page: Page) {
  const toggle = page.getByRole("button", { name: "Layout", exact: true });
  if ((await toggle.getAttribute("aria-pressed")) !== "true") await toggle.click();
}

async function saved(page: Page) {
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);
}

/** "A portrait report with a landscape section for a wide table." */
async function reportWithLandscapeTable(page: Page) {
  await body(page).click();
  await page.keyboard.type("The report, in portrait.");
  await (await tool(page, "Section break")).click();
  await page.keyboard.type("The wide table, in landscape.");

  await pageSetup(page);
  await expect(page.getByRole("combobox", { name: "Applies to" })).toHaveValue("1");
  await page.getByRole("button", { name: "Landscape" }).click();
}

test.beforeEach(async ({ page }) => {
  test.slow();
  await signUp(page, uniqueEmail("sections"));
  await openNewDocument(page);
});

test("a landscape section in a portrait report", async ({ page }) => {
  await reportWithLandscapeTable(page);

  // A4 portrait at Normal margins leaves 6.27in for text; landscape 9.69in.
  await expect.poll(() => widthOf(page, "The wide table")).toBeGreaterThan(900);
  expect(await widthOf(page, "The report")).toBeLessThan(620);

  // Two pages, the second as wide as landscape paper.
  await expect(page.getByTestId("page-indicator")).toHaveText(/of 2$/);
  const papers = page.locator(".folium-paper");
  await expect(papers).toHaveCount(2);
  const [first, second] = [await papers.nth(0).boundingBox(), await papers.nth(1).boundingBox()];
  expect(second!.width).toBeGreaterThan(first!.width + 300);
  expect(second!.height).toBeLessThan(first!.height);

  await page.screenshot({ path: "test-results/sections/landscape.png", fullPage: true });

  // Kept: the section's setup travels in the document.
  await saved(page);
  await page.reload();
  await expect.poll(() => widthOf(page, "The wide table")).toBeGreaterThan(900);
  expect(await widthOf(page, "The report")).toBeLessThan(620);
});

test("section settings never leak to other sections", async ({ page }) => {
  await reportWithLandscapeTable(page);
  await expect.poll(() => widthOf(page, "The wide table")).toBeGreaterThan(900);
  const wide = await widthOf(page, "The wide table");

  // Narrow margins for the first section only.
  await para(page, "The report").click();
  await pageSetup(page);
  await expect(page.getByRole("combobox", { name: "Applies to" })).toHaveValue("0");
  await page.getByRole("group", { name: "Margin presets" }).getByRole("button", { name: /Narrow/ }).click();

  // The report widens by an inch; the landscape section is exactly as it was.
  await expect.poll(() => widthOf(page, "The report")).toBeGreaterThan(690);
  expect(await widthOf(page, "The wide table")).toBeCloseTo(wide, 0);
});

test("each section prints on its own paper", async ({ page }) => {
  await reportWithLandscapeTable(page);
  await expect.poll(() => widthOf(page, "The wide table")).toBeGreaterThan(900);

  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  const boxes = [...pdf.matchAll(/\/MediaBox\s*\[\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*\]/g)].map((m) => [
    Number(m[3]),
    Number(m[4]),
  ]);
  expect(boxes).toHaveLength(2);
  const [portrait, landscape] = boxes;
  expect(portrait[0]).toBeLessThan(portrait[1]);
  expect(landscape[0]).toBeGreaterThan(landscape[1]);
});
