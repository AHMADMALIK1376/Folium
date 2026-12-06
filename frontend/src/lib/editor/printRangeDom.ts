/**
 * Restricting a print or PDF export to a page span (#69, E12), at the DOM
 * level.
 *
 * Page view breaks a document into pages by decoration alone (pagination.ts):
 * nothing in the document marks where one page ends and the next begins, so
 * there is no element "the third page" to show or hide. What we can do is
 * walk the document's top-level blocks — the same grain pagination.ts breaks
 * between — and ask of each, via `pageAt`, which page it landed on. A block
 * outside the chosen span is marked with a data attribute that a print-only
 * stylesheet rule (globals.css) turns into `display: none`.
 *
 * A paragraph that straddles the chosen span's edge (pagination.ts splits
 * paragraphs mid-line, not just between blocks) is kept whole: it shows if
 * any of it falls in range. Trimming a paragraph to its in-range lines would
 * need the same line-measuring pass pagination.ts already does, for a case
 * the issue's own scenarios do not ask for.
 */
import type { Editor } from "@tiptap/react";

import { pageAt } from "./pagination";
import type { PageSpan } from "./printRange";

/** The attribute a print-only rule in globals.css hides. */
export const PRINT_HIDDEN_ATTR = "data-print-page-hidden";

/** Marks every top-level block outside `span` with the print-hidden
 *  attribute, and returns the elements marked, so they can be unmarked again
 *  once printing is done. Elements already marked (nested calls, or a retry)
 *  are left alone and not returned twice. */
export function hidePagesOutsideRange(editor: Editor, span: PageSpan): HTMLElement[] {
  const marked: HTMLElement[] = [];
  const { state, view } = editor;
  state.doc.forEach((_node, offset) => {
    // A position just inside the block, so a break exactly at its start
    // still counts it on the page that follows (the block that starts a
    // page belongs to that page, not the one before it).
    const page = pageAt(state, offset + 1);
    if (page == null) return;
    if (page >= span.from && page <= span.to) return;
    const dom = view.nodeDOM(offset);
    if (dom instanceof HTMLElement && !dom.hasAttribute(PRINT_HIDDEN_ATTR)) {
      dom.setAttribute(PRINT_HIDDEN_ATTR, "true");
      marked.push(dom);
    }
  });
  return marked;
}

/** Undoes hidePagesOutsideRange. Safe to call with elements already removed
 *  from the document (a save or a collaborator's edit in between). */
export function unhidePages(elements: HTMLElement[]): void {
  for (const el of elements) el.removeAttribute(PRINT_HIDDEN_ATTR);
}
