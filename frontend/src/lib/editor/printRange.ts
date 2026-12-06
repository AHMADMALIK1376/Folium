/**
 * Print preview's page range (#69, E12): which of the paginated document's
 * pages a print or PDF export should include.
 *
 * Kept free of the editor and the DOM on purpose — the validity of a range is
 * arithmetic, independent of how it reaches the page. What touches the editor
 * (hiding out-of-range content before `window.print()`) lives in
 * printRangeDom.ts beside it, which this module's types feed.
 */

/** All pages, the one holding the caret, or a chosen span. The inputs a
 *  person can pick in the Print preview dialog's sidebar. */
export type PrintRangeMode = "all" | "current" | "custom";

export interface PrintRangeSelection {
  mode: PrintRangeMode;
  /** Only meaningful when mode is "custom"; 1-based, inclusive. */
  from: number;
  to: number;
}

/** A resolved, inclusive, 1-based page span. */
export interface PageSpan {
  from: number;
  to: number;
}

/** Whether a custom range's own bounds make sense, independent of whether
 *  they fit a particular document: integers, from no greater than to. */
export function isWellFormedCustomRange(from: number, to: number): boolean {
  return Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to >= 1 && from <= to;
}

/** Resolves a selection against a document of `pageCount` pages, with the
 *  caret on `currentPage`. Null means the selection does not print anything:
 *  an out-of-bounds or reversed custom range. "all" and "current" are always
 *  valid once there is at least one page. */
export function resolvePrintRange(
  selection: PrintRangeSelection,
  pageCount: number,
  currentPage: number,
): PageSpan | null {
  if (pageCount < 1) return null;
  switch (selection.mode) {
    case "all":
      return { from: 1, to: pageCount };
    case "current": {
      const page = Math.min(Math.max(currentPage, 1), pageCount);
      return { from: page, to: page };
    }
    case "custom": {
      const { from, to } = selection;
      if (!isWellFormedCustomRange(from, to)) return null;
      if (from > pageCount || to > pageCount) return null;
      return { from, to };
    }
  }
}

/** Whether a selection prints the whole document: nothing needs hiding. */
export function isFullRange(span: PageSpan, pageCount: number): boolean {
  return span.from <= 1 && span.to >= pageCount;
}
