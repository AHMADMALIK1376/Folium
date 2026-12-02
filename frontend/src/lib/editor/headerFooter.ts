/** Headers and footers: what they hold, which one a page gets, and how they
 *  are drawn.
 *
 * Stored with the page setup (backend app/schemas/page_setup.py, which bounds
 * every field). One header and one footer for the whole document, with Word's
 * two options: a different first page, and different odd and even pages. Each
 * has three places — left, centre, right — holding text (bold or italic) and
 * two fields, the page's number and the number of pages, filled in per page.
 */

export type InlineMarkType = "bold" | "italic";

export type InlineItem =
  | { type: "text"; text: string; marks?: { type: InlineMarkType }[] }
  | { type: "pageNumber" }
  | { type: "pageCount" };

export type SlotName = "left" | "center" | "right";

export type Slots = Record<SlotName, InlineItem[]>;

export type NumberFormat = "decimal" | "lower-roman" | "upper-alpha";

export type HeaderFooter = {
  different_first: boolean;
  different_odd_even: boolean;
  numbering: { format: NumberFormat; start: number };
  header: Slots;
  footer: Slots;
  first_header: Slots;
  first_footer: Slots;
  even_header: Slots;
  even_footer: Slots;
};

/** The six headers and footers by name. `header` and `footer` are every
 *  page's, or the odd pages' when odd and even differ. */
export type Variant = "header" | "footer" | "first_header" | "first_footer" | "even_header" | "even_footer";

export const SLOTS: SlotName[] = ["left", "center", "right"];

export const emptySlots = (): Slots => ({ left: [], center: [], right: [] });

export function emptyHeaderFooter(): HeaderFooter {
  return {
    different_first: false,
    different_odd_even: false,
    numbering: { format: "decimal", start: 1 },
    header: emptySlots(),
    footer: emptySlots(),
    first_header: emptySlots(),
    first_footer: emptySlots(),
    even_header: emptySlots(),
    even_footer: emptySlots(),
  };
}

/** Fills in whatever a stored value leaves out. */
export function withHeaderFooterDefaults(value: Partial<HeaderFooter> | null | undefined): HeaderFooter {
  const base = emptyHeaderFooter();
  if (!value) return base;
  const slots = (s: Partial<Slots> | undefined): Slots => ({ ...emptySlots(), ...(s ?? {}) });
  return {
    different_first: value.different_first ?? false,
    different_odd_even: value.different_odd_even ?? false,
    numbering: { ...base.numbering, ...(value.numbering ?? {}) },
    header: slots(value.header),
    footer: slots(value.footer),
    first_header: slots(value.first_header),
    first_footer: slots(value.first_footer),
    even_header: slots(value.even_header),
    even_footer: slots(value.even_footer),
  };
}

export const isEmptySlots = (slots: Slots) => SLOTS.every((s) => slots[s].length === 0);

/** Whether there is anything to draw at all. */
export function hasHeaderOrFooter(hf: HeaderFooter | null | undefined): boolean {
  if (!hf) return false;
  const variants: Variant[] = ["header", "footer"];
  if (hf.different_first) variants.push("first_header", "first_footer");
  if (hf.different_odd_even) variants.push("even_header", "even_footer");
  return variants.some((v) => !isEmptySlots(hf[v]));
}

/** The number printed on the `index`th page (1-based), before formatting. */
export const displayNumber = (hf: HeaderFooter, index: number) => hf.numbering.start + index - 1;

/** Which header and footer the `index`th page (1-based) gets. Odd and even go
 *  by the number printed on it, as in Word, not by where it falls. */
export function variantsFor(hf: HeaderFooter, index: number): { header: Variant; footer: Variant } {
  if (hf.different_first && index === 1) return { header: "first_header", footer: "first_footer" };
  if (hf.different_odd_even && displayNumber(hf, index) % 2 === 0) {
    return { header: "even_header", footer: "even_footer" };
  }
  return { header: "header", footer: "footer" };
}

export const VARIANT_LABELS: Record<Variant, string> = {
  header: "Header",
  footer: "Footer",
  first_header: "First page header",
  first_footer: "First page footer",
  even_header: "Even page header",
  even_footer: "Even page footer",
};

/** What the editing tab says: which header, and which pages it covers. */
export function variantLabel(hf: HeaderFooter, variant: Variant): string {
  if (variant === "header" || variant === "footer") {
    const name = variant === "header" ? "Header" : "Footer";
    if (hf.different_odd_even) return `Odd page ${name.toLowerCase()}`;
    return hf.different_first ? `${name} · all pages but the first` : `${name} · all pages`;
  }
  return VARIANT_LABELS[variant];
}

function toRoman(n: number): string {
  const table: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  for (const [value, numeral] of table) {
    while (n >= value) {
      out += numeral;
      n -= value;
    }
  }
  return out;
}

function toAlpha(n: number): string {
  // A … Z, AA … AZ, as spreadsheets and Word count.
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function formatPageNumber(n: number, format: NumberFormat): string {
  if (format === "lower-roman") return toRoman(n);
  if (format === "upper-alpha") return toAlpha(n);
  return String(n);
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]);

/** One place's content as HTML, fields filled in. Text is escaped: header text
 *  is the author's, and this goes into innerHTML. */
export function slotHtml(items: InlineItem[], page: string, pages: string): string {
  return items
    .map((item) => {
      if (item.type === "pageNumber") return `<span data-field="page">${escapeHtml(page)}</span>`;
      if (item.type === "pageCount") return `<span data-field="pages">${escapeHtml(pages)}</span>`;
      let html = escapeHtml(item.text);
      for (const mark of item.marks ?? []) {
        html = mark.type === "bold" ? `<strong>${html}</strong>` : `<em>${html}</em>`;
      }
      return html;
    })
    .join("");
}

/** A whole header or footer as HTML: three places in a row. */
export function slotsHtml(slots: Slots, page: string, pages: string): string {
  return SLOTS.map((s) => `<span class="folium-hf-${s}">${slotHtml(slots[s], page, pages)}</span>`).join("");
}

/** The text of a header or footer for a page, fields filled in — for tests,
 *  and for print rules that can only carry text. */
export function slotText(items: InlineItem[], page: string, pages: string): string {
  return items
    .map((item) =>
      item.type === "pageNumber" ? page : item.type === "pageCount" ? pages : item.text,
    )
    .join("");
}

// ---------------------------------------------------------------- print

const CSS_COUNTER: Record<NumberFormat, string> = {
  decimal: "decimal",
  "lower-roman": "lower-roman",
  "upper-alpha": "upper-alpha",
};

function cssContent(items: InlineItem[], format: NumberFormat): string {
  if (items.length === 0) return '""';
  return items
    .map((item) => {
      if (item.type === "pageNumber") return `counter(page, ${CSS_COUNTER[format]})`;
      // CSS has no "pages in another style" worth the trouble; the count is a count.
      if (item.type === "pageCount") return "counter(pages)";
      return JSON.stringify(item.text);
    })
    .join(" ");
}

const BOX: Record<SlotName, string> = { left: "left", center: "center", right: "right" };

function boxes(where: "top" | "bottom", slots: Slots, format: NumberFormat) {
  return SLOTS.map(
    (s) => `  @${where}-${BOX[s]} { content: ${cssContent(slots[s], format)}; font: 10.5px/1.4 sans-serif; color: dimgray; }`,
  ).join("\n");
}

/** Headers and footers for continuous view's printout, where the browser lays
 *  out the pages: CSS page-margin boxes, which carry text and page counters
 *  but not bold or italic. Page view prints its own (pagination.ts). */
export function headerFooterPrintCss(hf: HeaderFooter | null | undefined): string {
  if (!hf || !hasHeaderOrFooter(hf)) return "";
  const f = hf.numbering.format;
  const rules: string[] = [];
  const page = (selector: string, header: Slots, footer: Slots) =>
    rules.push(`@page${selector} {\n${boxes("top", header, f)}\n${boxes("bottom", footer, f)}\n}`);
  page("", hf.header, hf.footer);
  // With a different start, odd and even swap sides: page 1 printed as "2" is
  // even. Chrome's :left/:right follow the sheet, so this only holds from 1.
  if (hf.different_odd_even) page(":left", hf.even_header, hf.even_footer);
  if (hf.different_first) page(":first", hf.first_header, hf.first_footer);
  const reset = hf.numbering.start > 1 ? `\nbody { counter-reset: page ${hf.numbering.start - 1}; }` : "";
  return `@media print {\n${rules.join("\n")}${reset}\n}`;
}

// ---------------------------------------------------------------- page numbers

export type PageNumberOptions = {
  position: "top" | "bottom";
  alignment: "left" | "center" | "right" | "outside";
  format: NumberFormat;
  start: number;
  showOnFirstPage: boolean;
};

const FIELD: InlineItem[] = [{ type: "pageNumber" }];

/** What the Page numbers dialog's Insert does.
 *
 * Puts the page number in the chosen place of every header (or footer), so it
 * shows on every page; "outside" means the left of even pages and the right of
 * odd ones, which needs odd and even pages to differ, so it turns that on.
 * Hiding it on the first page turns on a different first page — the way Word
 * does it — leaving that page's own header and footer as they were.
 */
export function applyPageNumbers(hf: HeaderFooter, options: PageNumberOptions): HeaderFooter {
  const kind = options.position === "top" ? "header" : "footer";
  const even = `even_${kind}` as const;
  const next: HeaderFooter = {
    ...hf,
    numbering: { format: options.format, start: Math.max(1, Math.round(options.start) || 1) },
    [kind]: { ...hf[kind] },
    [even]: { ...hf[even] },
  };
  if (options.alignment === "outside") {
    next.different_odd_even = true;
    next[kind] = { ...next[kind], right: FIELD };
    next[even] = { ...next[even], left: FIELD };
  } else {
    next[kind] = { ...next[kind], [options.alignment]: FIELD };
    if (next.different_odd_even) next[even] = { ...next[even], [options.alignment]: FIELD };
  }
  if (!options.showOnFirstPage) next.different_first = true;
  return next;
}
