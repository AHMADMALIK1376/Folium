import type { Locator, Page } from "@playwright/test";

/** The toolbar's groups. Since the E1 shell, headings, alignment, inserts and
 *  the rarer marks sit one click away behind these; their buttons keep their
 *  names, so a test finds "Heading 1" exactly as before, after opening its
 *  group. */
const GROUPS = [/^Paragraph style/, /^Alignment$/, /^Insert$/, /^More formatting$/];

async function visible(locator: Locator) {
  return locator
    .first()
    .waitFor({ state: "visible", timeout: 750 })
    .then(() => true)
    .catch(() => false);
}

/** A toolbar button by name, opening whichever group holds it. */
export async function tool(page: Page, name: string | RegExp): Promise<Locator> {
  const target = page.getByRole("button", { name, exact: typeof name === "string" }).first();
  if (await visible(target)) return target;
  for (const group of GROUPS) {
    await page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: group }).click();
    if (await visible(target)) return target;
    await page.keyboard.press("Escape");
  }
  throw new Error(`No toolbar button named ${String(name)}, in the row or any group`);
}

/** Opens the top bar's More menu. */
export async function openDocumentMenu(page: Page) {
  await page.getByRole("button", { name: "More document actions" }).click();
}

/** Chooses an item from the top bar's More menu (Export…, Find, Save as template). */
export async function documentAction(page: Page, name: string | RegExp) {
  await openDocumentMenu(page);
  await page.getByRole("menuitem", { name }).click();
}
