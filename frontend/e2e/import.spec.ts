import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";

// Reused rather than duplicated: this is the same 30-document corpus built
// for #66's backend fidelity tests (backend/tests/fixtures/docx), so a
// `.docx` with footnotes to exercise the import-fidelity banner (#67)
// doesn't need a second fixture of its own.
const DOCX_FIXTURES = path.resolve(__dirname, "../../backend/tests/fixtures/docx");

const MARKDOWN = `# Quarterly notes

Some **bold** text and some *italic* text.

- First item
- Second item
`;

test("a .md file becomes a document with its structure intact", async ({ page }) => {
  await signUp(page, uniqueEmail());

  // setInputFiles takes the buffer directly, so nothing is written to disk —
  // and nothing lands on C:.
  await page.getByLabel(/import a \.docx, \.txt or \.md file/i).setInputFiles({
    name: "quarterly.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(MARKDOWN, "utf-8"),
  });

  // Importing opens the document, unlike creating a blank one.
  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);

  const body = page.getByRole("textbox", { name: /document body/i });
  // Nodes, not just text: an h1 and a list item prove the backend's converter
  // produced real TipTap structure rather than a wall of paragraphs.
  await expect(body.locator("h1")).toHaveText("Quarterly notes");
  await expect(body.locator("li").first()).toContainText("First item");
  await expect(body.locator("strong").first()).toHaveText("bold");

  // The title comes from the filename, without its extension.
  await expect(page.getByRole("textbox", { name: /document title/i })).toHaveValue(
    /quarterly/i,
  );

  // And it survives a reload, which means it is in the database.
  await page.reload();
  await expect(body.locator("h1")).toHaveText("Quarterly notes");
});

test("a .txt file imports as paragraphs", async ({ page }) => {
  await signUp(page, uniqueEmail());

  await page.getByLabel(/import a \.docx, \.txt or \.md file/i).setInputFiles({
    name: "plain.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("First paragraph.\n\nSecond paragraph.\n", "utf-8"),
  });

  await expect(page).toHaveURL(/\/documents\//);
  const body = page.getByRole("textbox", { name: /document body/i });
  await expect(body.locator("p").first()).toContainText("First paragraph.");
  // A .txt file has no headings to find, so nothing should have invented any.
  await expect(body.locator("h1")).toHaveCount(0);
});

test("an unsupported file type is refused without uploading", async ({ page }) => {
  await signUp(page, uniqueEmail());

  let importAttempted = false;
  page.on("request", (request) => {
    if (request.url().includes("/documents/import")) importAttempted = true;
  });

  await page.getByLabel(/import a \.docx, \.txt or \.md file/i).setInputFiles({
    name: "report.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4 not really a pdf", "utf-8"),
  });

  await expect(page.getByRole("alert").filter({ hasText: /only \.docx, \.txt and \.md/i })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard/);
  expect(importAttempted).toBe(false);
});

test("a .docx with footnotes imports and shows what couldn't be kept", async ({ page }) => {
  await signUp(page, uniqueEmail());

  await page.getByLabel(/import a \.docx, \.txt or \.md file/i).setInputFiles(
    path.join(DOCX_FIXTURES, "thesis-01-renewable-microgrids.docx"),
  );

  await expect(page).toHaveURL(/\/documents\/[0-9a-f-]{36}/);

  // The document itself came through — this isn't a failure state.
  const body = page.getByRole("textbox", { name: /document body/i });
  await expect(body.locator("h1, h2").first()).toBeVisible();

  const banner = page.getByRole("status").filter({ hasText: /couldn.t be kept/i });
  await expect(banner).toBeVisible();
  await expect(banner).toContainText(/thesis-01-renewable-microgrids\.docx/);

  await banner.getByRole("button", { name: /see what changed/i }).click();
  const dialog = page.getByRole("dialog", { name: /import report/i });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/footnotes/i);
  // Reassurance that this is a reshaping, not a loss.
  await expect(dialog).toContainText(/came in as it was/i);
  await page.keyboard.press("Escape");

  // The banner is a one-time, this-navigation-only notice (sessionStorage,
  // not a column on the document): reloading drops it, same as dismissing it
  // would, because by then the person has already seen it.
  await page.reload();
  await expect(page.getByRole("status").filter({ hasText: /couldn.t be kept/i })).toHaveCount(0);
});

test("dismissing the import banner hides it", async ({ page }) => {
  await signUp(page, uniqueEmail());

  await page.getByLabel(/import a \.docx, \.txt or \.md file/i).setInputFiles(
    path.join(DOCX_FIXTURES, "thesis-01-renewable-microgrids.docx"),
  );

  const banner = page.getByRole("status").filter({ hasText: /couldn.t be kept/i });
  await expect(banner).toBeVisible();
  await banner.getByRole("button", { name: /dismiss/i }).click();
  await expect(banner).toHaveCount(0);
});
