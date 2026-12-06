import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { signUp, uniqueEmail } from "./support/auth";
import { documentAction, tool } from "./support/editor";

test("a document downloads as Markdown, with its formatting", async ({ page }) => {
  test.slow();

  await signUp(page, uniqueEmail());

  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);

  const body = page.getByRole("textbox", { name: /document body/i });
  await body.click();
  await (await tool(page, "Heading 1")).click();
  await page.keyboard.type("Quarterly notes");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^paragraph style/i }).click();
  await page.keyboard.type("A plain sentence.");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /bulleted list/i }).click();
  await page.keyboard.type("First item");

  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    documentAction(page, "Export…").then(() =>
      page.getByRole("button", { name: /download as markdown/i }).click(),
    ),
  ]);

  // The file's contents, not merely that a download happened — the conversion
  // is the part worth proving.
  const path = await download.path();
  const markdown = readFileSync(path, "utf-8");

  expect(markdown).toContain("# Quarterly notes");
  expect(markdown).toContain("A plain sentence.");
  expect(markdown).toContain("- First item");

  // And the name comes from the document, not from the browser's default.
  expect(download.suggestedFilename()).toMatch(/\.md$/);
});

test("a document downloads as .docx, as a real Word package", async ({ page }) => {
  // #68. Not a full python-docx fidelity check (this is the frontend suite,
  // not the backend's) -- that lives in test_docx_export.py and the
  // round-trip fixture test. This just proves the button is wired to the
  // right endpoint and what comes back really is an OOXML package, not an
  // error page or an empty file saved with the right extension.
  test.slow();

  await signUp(page, uniqueEmail("docx"));

  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);

  const body = page.getByRole("textbox", { name: /document body/i });
  await body.click();
  await (await tool(page, "Heading 1")).click();
  await page.keyboard.type("Quarterly notes");
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: /^paragraph style/i }).click();
  await page.keyboard.type("A plain sentence.");

  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    documentAction(page, "Export…").then(() =>
      page.getByRole("button", { name: /download as word/i }).click(),
    ),
  ]);

  expect(download.suggestedFilename()).toMatch(/\.docx$/);

  const bytes = readFileSync(await download.path());
  expect(bytes.subarray(0, 2).toString("latin1")).toBe("PK"); // every .docx is a zip
  // The two OOXML package parts no .docx is ever missing, as plain bytes in
  // the archive's local file headers -- a real check of the package's shape
  // without pulling in a zip-reading dependency just for this one test.
  const raw = bytes.toString("latin1");
  expect(raw).toContain("[Content_Types].xml");
  expect(raw).toContain("word/document.xml");
});

test("a viewer can export a document shared with them", async ({ browser }) => {
  test.slow();

  const ownerContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  const guest = await guestContext.newPage();

  const guestEmail = uniqueEmail("viewer");
  await signUp(owner, uniqueEmail("owner"));
  await signUp(guest, guestEmail);

  await owner.getByRole("button", { name: /new document/i }).click();
  await owner.getByRole("link", { name: /untitled document/i }).click();
  await owner.getByRole("textbox", { name: /document body/i }).click();
  await owner.keyboard.type("Shared for reading");
  await expect(owner.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);

  await owner.getByRole("button", { name: /^share$/i }).click();
  const dialog = owner.getByRole("dialog");
  await dialog.getByRole("textbox", { name: /email/i }).fill(guestEmail);
  await dialog
    .getByRole("combobox", { name: /permission for the new/i })
    .selectOption("view");
  await dialog.getByRole("button", { name: /^share$/i }).click();
  await expect(dialog.getByText(guestEmail)).toBeVisible();

  await guest.goto("/dashboard");
  await guest.getByRole("link", { name: /untitled document/i }).click();
  await expect(guest.getByText(/read-only/i)).toBeVisible();

  // Exporting is reading: someone who can see every word loses nothing by
  // keeping a copy, so the control is offered to viewers too.
  const [download] = await Promise.all([
    guest.waitForEvent("download"),
    documentAction(guest, "Export…").then(() =>
      guest.getByRole("button", { name: /download as markdown/i }).click(),
    ),
  ]);

  expect(readFileSync(await download.path(), "utf-8")).toContain("Shared for reading");

  await ownerContext.close();
  await guestContext.close();
});

test("a quote, a code block and struck text all survive export", async ({ page }) => {
  // The assertion that would have caught Phase 6-i's bug. The test above only
  // ever checked "# " and "- ", so a blockquote exporting as an empty string
  // passed it every time.
  test.slow();

  await signUp(page, uniqueEmail("rich"));

  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);

  await page.getByRole("textbox", { name: /document body/i }).click();

  await (await tool(page, "Quote")).click();
  await page.keyboard.type("A quoted line");
  // Enter twice to leave the quote, NOT a second click on the button: clicking
  // it again toggles the blockquote off the line just typed, which is exactly
  // what this test caught the first time it ran. The second Enter lifts an
  // empty paragraph out of the quote, which is ProseMirror's own behaviour.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await (await tool(page, "Strikethrough")).click();
  await page.keyboard.type("struck through");
  await (await tool(page, "Strikethrough")).click();

  await page.keyboard.press("Enter");
  await (await tool(page, "Code block")).click();
  await page.keyboard.type("weight = a ** b");

  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    documentAction(page, "Export…").then(() =>
      page.getByRole("button", { name: /download as markdown/i }).click(),
    ),
  ]);

  const markdown = readFileSync(await download.path(), "utf-8");

  expect(markdown).toContain("> A quoted line");
  expect(markdown).toContain("~~struck through~~");
  expect(markdown).toContain("```");
  // Unescaped inside the fence: a backslash there would change the code.
  expect(markdown).toContain("weight = a ** b");
});

test("printing, which is also PDF export, leaves out the app's navigation", async ({ page }) => {
  // #45. The sidebar arrived after print support and was never marked for it,
  // so every PDF carried "Documents, Starred, Trash, Folders" in a column
  // beside a squeezed document.
  await signUp(page, uniqueEmail());
  await page.getByRole("button", { name: /new document/i }).click();
  await page.getByRole("link", { name: /untitled document/i }).click();
  await expect(page).toHaveURL(/\/documents\//);

  const body = page.getByRole("textbox", { name: /document body/i });
  await body.click();
  await page.keyboard.type("Only this belongs on paper.");
  await expect(page.getByRole("status", { name: /save status/i })).toHaveText(/^saved$/i);

  // Since the E1 shell the editor has no sidebar of its own, but the same rule
  // holds for its top bar, toolbar and status bar: none of it is the document.
  const chrome = [
    page.getByRole("toolbar", { name: /formatting/i }),
    page.getByRole("textbox", { name: /document title/i }),
    page.getByRole("status", { name: /document statistics/i }),
  ];
  for (const part of chrome) await expect(part).toBeVisible();

  // Continuous view, which prints a title above the text. Page view prints
  // exactly the pages on screen and adds nothing (page-view.spec.ts).
  await page.getByRole("button", { name: "Continuous" }).click();

  await page.emulateMedia({ media: "print" });

  for (const part of chrome) await expect(part).toBeHidden();
  await expect(body).toContainText("Only this belongs on paper.");
  // And the document has the width back: nothing holds a column for the
  // sidebar. With it, the body started ~230px in; the shell's padding is 24px.
  const box = await body.boundingBox();
  expect(box!.x).toBeLessThan(100);

  // The printed title lines up with the text beneath it.
  const title = page.getByRole("heading", { level: 1, name: /untitled document/i });
  const titleBox = await title.boundingBox();
  expect(Math.abs(titleBox!.x - box!.x)).toBeLessThan(2);
});
