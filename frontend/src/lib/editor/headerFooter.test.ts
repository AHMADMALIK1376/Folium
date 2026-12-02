import { describe, expect, it } from "vitest";

import {
  applyPageNumbers,
  emptyHeaderFooter,
  formatPageNumber,
  hasHeaderOrFooter,
  headerFooterPrintCss,
  slotHtml,
  slotText,
  variantLabel,
  variantsFor,
  withHeaderFooterDefaults,
  type HeaderFooter,
  type InlineItem,
} from "./headerFooter";

const text = (t: string): InlineItem => ({ type: "text", text: t });
const pageOfPages: InlineItem[] = [text("Page "), { type: "pageNumber" }, text(" of "), { type: "pageCount" }];

function hf(patch: Partial<HeaderFooter> = {}): HeaderFooter {
  return { ...emptyHeaderFooter(), ...patch };
}

describe("variantsFor", () => {
  it("gives every page the same header and footer by default", () => {
    // The rule: a header edit applies to every page that uses it.
    for (const page of [1, 2, 3, 10]) {
      expect(variantsFor(hf(), page)).toEqual({ header: "header", footer: "footer" });
    }
  });

  it("gives the first page its own when the first page differs", () => {
    const value = hf({ different_first: true });
    expect(variantsFor(value, 1)).toEqual({ header: "first_header", footer: "first_footer" });
    expect(variantsFor(value, 2)).toEqual({ header: "header", footer: "footer" });
  });

  it("alternates by the number printed on the page when odd and even differ", () => {
    const value = hf({ different_odd_even: true });
    expect(variantsFor(value, 1).header).toBe("header");
    expect(variantsFor(value, 2).header).toBe("even_header");
    // Numbered from 2, the first page is an even page.
    const fromTwo = hf({ different_odd_even: true, numbering: { format: "decimal", start: 2 } });
    expect(variantsFor(fromTwo, 1).header).toBe("even_header");
  });

  it("lets the first page win over odd and even", () => {
    const value = hf({ different_first: true, different_odd_even: true });
    expect(variantsFor(value, 1).header).toBe("first_header");
  });
});

describe("formatPageNumber", () => {
  it("counts in numbers, small roman numerals and capital letters", () => {
    expect(formatPageNumber(9, "decimal")).toBe("9");
    expect(formatPageNumber(4, "lower-roman")).toBe("iv");
    expect(formatPageNumber(14, "lower-roman")).toBe("xiv");
    expect(formatPageNumber(1, "upper-alpha")).toBe("A");
    expect(formatPageNumber(27, "upper-alpha")).toBe("AA");
  });
});

describe("slotHtml", () => {
  it("fills in the fields for the page", () => {
    expect(slotText(pageOfPages, "3", "9")).toBe("Page 3 of 9");
    expect(slotHtml(pageOfPages, "3", "9")).toBe(
      'Page <span data-field="page">3</span> of <span data-field="pages">9</span>',
    );
  });

  it("escapes the author's text, which is going into innerHTML", () => {
    expect(slotHtml([text("<img src=x onerror=alert(1)>")], "1", "1")).toBe(
      "&lt;img src=x onerror=alert(1)&gt;",
    );
  });

  it("keeps bold and italic", () => {
    expect(slotHtml([{ type: "text", text: "Acme", marks: [{ type: "bold" }, { type: "italic" }] }], "1", "1")).toBe(
      "<em><strong>Acme</strong></em>",
    );
  });
});

describe("applyPageNumbers", () => {
  const base = { format: "decimal", start: 1, showOnFirstPage: true } as const;

  it("puts the number in the chosen place of every footer", () => {
    const next = applyPageNumbers(hf(), { ...base, position: "bottom", alignment: "center" });
    expect(next.footer.center).toEqual([{ type: "pageNumber" }]);
    expect(next.header.center).toEqual([]);
  });

  it("puts it on the outside edge, turning on odd and even pages", () => {
    const next = applyPageNumbers(hf(), { ...base, position: "top", alignment: "outside" });
    expect(next.different_odd_even).toBe(true);
    expect(next.header.right).toEqual([{ type: "pageNumber" }]);
    expect(next.even_header.left).toEqual([{ type: "pageNumber" }]);
  });

  it("hides it on the first page by giving that page its own footer", () => {
    const next = applyPageNumbers(hf(), { ...base, position: "bottom", alignment: "right", showOnFirstPage: false });
    expect(next.different_first).toBe(true);
    expect(next.first_footer.right).toEqual([]);
  });

  it("sets the style and the starting number", () => {
    const next = applyPageNumbers(hf(), { ...base, position: "bottom", alignment: "left", format: "lower-roman", start: 3 });
    expect(next.numbering).toEqual({ format: "lower-roman", start: 3 });
  });
});

describe("variantLabel", () => {
  it("says which pages an edit reaches", () => {
    expect(variantLabel(hf(), "header")).toBe("Header · all pages");
    expect(variantLabel(hf({ different_first: true }), "header")).toBe("Header · all pages but the first");
    expect(variantLabel(hf({ different_odd_even: true }), "footer")).toBe("Odd page footer");
    expect(variantLabel(hf(), "first_header")).toBe("First page header");
  });
});

describe("headerFooterPrintCss", () => {
  it("is nothing when there is nothing to print", () => {
    expect(headerFooterPrintCss(null)).toBe("");
    expect(headerFooterPrintCss(hf())).toBe("");
    expect(hasHeaderOrFooter(hf())).toBe(false);
  });

  it("prints page-margin boxes with page counters", () => {
    const css = headerFooterPrintCss(hf({ footer: { left: [], center: pageOfPages, right: [] } }));
    expect(css).toContain("@bottom-center { content: \"Page \" counter(page, decimal) \" of \" counter(pages)");
  });

  it("gives the first page its own boxes", () => {
    const css = headerFooterPrintCss(hf({ different_first: true, header: { left: [text("Acme")], center: [], right: [] } }));
    expect(css).toContain("@page:first");
  });
});

describe("withHeaderFooterDefaults", () => {
  it("fills in what a stored value leaves out", () => {
    const value = withHeaderFooterDefaults({ header: { left: [text("x")] } as never });
    expect(value.header).toEqual({ left: [text("x")], center: [], right: [] });
    expect(value.numbering).toEqual({ format: "decimal", start: 1 });
  });
});
