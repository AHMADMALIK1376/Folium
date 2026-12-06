import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";
import { Pagination, paginationKey, type PageBreak } from "./pagination";
import { hidePagesOutsideRange, PRINT_HIDDEN_ATTR, PrintRange, unhidePages } from "./printRangeDom";

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

const p = (text: string): JSONContent => ({
  type: "paragraph",
  attrs: { textAlign: null },
  content: [{ type: "text", text }],
});

/** A dummy PageBreak: only `pos` and `page` matter to pageAt/hidePagesOutsideRange. */
function breakAt(pos: number, page: number): PageBreak {
  return { pos, page, height: 0, inline: false, bandTop: 0, collapse: 0, section: 0 };
}

/** A real editor, four top-level paragraphs, paginated with synthetic breaks
 *  set directly through the plugin's own meta (pagination.ts's `meta.breaks`
 *  branch) rather than measured: jsdom has no layout to measure, and the
 *  break positions are exactly what this test needs to control. One break
 *  splits the document after the second paragraph, so pages are {A, B} and
 *  {C, D}. */
function makePaginated() {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), Pagination.configure({ enabled: true }), PrintRange],
    content: { type: "doc", content: [p("A"), p("B"), p("C"), p("D")] },
  });
  const offsets: number[] = [];
  editor.state.doc.forEach((_node, offset) => offsets.push(offset));
  const breakPos = offsets[2]; // where paragraph "C" starts
  editor.view.dispatch(editor.state.tr.setMeta(paginationKey, { breaks: [breakAt(breakPos, 2)] }));
  return { editor, offsets };
}

/** The attribute a node decoration puts on an element is only visible once
 *  the view has rendered the decoration — nodeDOM reads the live DOM, which
 *  reflects decorations the same way it reflects the document. */
const domAt = (e: Editor, offset: number) => e.view.nodeDOM(offset) as HTMLElement;

describe("hidePagesOutsideRange", () => {
  it("hides only the paragraphs outside the chosen page span", () => {
    const { editor: e, offsets } = makePaginated();

    hidePagesOutsideRange(e, { from: 1, to: 1 });

    expect(domAt(e, offsets[0])).not.toHaveAttribute(PRINT_HIDDEN_ATTR); // A, page 1: kept
    expect(domAt(e, offsets[1])).not.toHaveAttribute(PRINT_HIDDEN_ATTR); // B, page 1: kept
    expect(domAt(e, offsets[2])).toHaveAttribute(PRINT_HIDDEN_ATTR); // C, page 2: hidden
    expect(domAt(e, offsets[3])).toHaveAttribute(PRINT_HIDDEN_ATTR); // D, page 2: hidden
  });

  it("hides nothing when the span covers the whole document", () => {
    const { editor: e, offsets } = makePaginated();

    hidePagesOutsideRange(e, { from: 1, to: 2 });

    for (const offset of offsets) expect(domAt(e, offset)).not.toHaveAttribute(PRINT_HIDDEN_ATTR);
  });

  it("survives an unrelated transaction: decorations are derived, not mapped stale", () => {
    const { editor: e, offsets } = makePaginated();

    hidePagesOutsideRange(e, { from: 1, to: 1 });
    // Any transaction at all — typing elsewhere, a collaborator's edit, the
    // selection moving — must not undo or go stale on the chosen span.
    e.commands.setTextSelection(1);

    expect(domAt(e, offsets[2])).toHaveAttribute(PRINT_HIDDEN_ATTR);
    expect(domAt(e, offsets[3])).toHaveAttribute(PRINT_HIDDEN_ATTR);
  });
});

describe("unhidePages", () => {
  it("clears every print-hidden decoration", () => {
    const { editor: e, offsets } = makePaginated();

    hidePagesOutsideRange(e, { from: 2, to: 2 });
    unhidePages(e);

    for (const offset of offsets) expect(domAt(e, offset)).not.toHaveAttribute(PRINT_HIDDEN_ATTR);
  });

  it("tolerates an editor that has already been destroyed", () => {
    const { editor: e } = makePaginated();
    e.destroy();
    expect(() => unhidePages(e)).not.toThrow();
  });
});
