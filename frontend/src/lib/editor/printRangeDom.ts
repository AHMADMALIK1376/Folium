/**
 * Restricting a print or PDF export to a page span (#69, E12).
 *
 * The first version of this marked top-level blocks directly, with plain DOM
 * `setAttribute` calls on the elements `editor.view.nodeDOM` returned. That
 * fought the editor: ProseMirror's view keeps its own MutationObserver on
 * exactly this DOM, to notice (and undo) anything that changes it outside a
 * transaction — composition artifacts, a stray extension, a browser
 * extension — because an edit it did not make itself is not one it can trust.
 * Our attribute qualified, and the elements we had just marked were quietly
 * rebuilt from the document a moment later, attribute and all gone. A
 * component test that waited a tick before checking (rather than asserting
 * in the same microtask as the mark) caught it; see printRangeDom.test.ts and
 * PrintPreviewDialog.test.tsx for both the earlier, misleadingly-passing
 * version and the one that replaced it.
 *
 * Decorations are the way to change what the view renders without that
 * fight: they come from a plugin, are read by the standard decoration
 * pipeline, and are part of what the view already expects to find in its own
 * DOM. A node decoration can carry our print-hidden attribute the same way,
 * and a print-only stylesheet rule (globals.css) turns it into
 * `display: none` only inside `window.print()` — nothing here touches the
 * screen.
 *
 * Page view breaks a document into pages by decoration alone too
 * (pagination.ts): nothing in the document marks where one page ends and the
 * next begins, so this walks the same top-level blocks pagination.ts breaks
 * between and asks of each, via `pageAt`, which page it landed on.
 *
 * A paragraph that straddles the chosen span's edge (pagination.ts splits
 * paragraphs mid-line, not just between blocks) is kept whole: it shows if
 * any of it falls in range. Trimming a paragraph to its in-range lines would
 * need the same line-measuring pass pagination.ts already does, for a case
 * the issue's own scenarios do not ask for.
 */
import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { pageAt } from "./pagination";
import type { PageSpan } from "./printRange";

/** The attribute a print-only rule in globals.css hides. */
export const PRINT_HIDDEN_ATTR = "data-print-page-hidden";

export const printRangeKey = new PluginKey<PageSpan | null>("printRange");

/** Computed in the `decorations` props callback, not in the plugin's own
 *  `apply`: `apply` runs while the transaction's new state is still being
 *  assembled field by field, and pagination.ts's breaks are a different
 *  plugin's field — reading them there is reading one not yet filled in for
 *  this pass, which is silently always "no breaks measured yet". The props
 *  callback runs once the state is whole, so this is the first point at
 *  which pagination.ts's current breaks can be read safely. */
function decorationsFor(state: EditorState, span: PageSpan | null): DecorationSet {
  if (!span) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  state.doc.forEach((node, offset) => {
    const page = pageAt(state, offset + 1);
    if (page == null) return;
    if (page >= span.from && page <= span.to) return;
    decorations.push(Decoration.node(offset, offset + node.nodeSize, { [PRINT_HIDDEN_ATTR]: "true" }));
  });
  return DecorationSet.create(state.doc, decorations);
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    printRange: {
      /** Decorates every top-level block outside `span` with the
       *  print-hidden attribute; null clears it. */
      setPrintHiddenRange: (span: PageSpan | null) => ReturnType;
    };
  }
}

/** Outside baseExtensions, like Pagination and FindReplace: decorations only,
 *  so nothing here is ever saved, collaborated on, or exported. */
export const PrintRange = Extension.create({
  name: "printRange",

  addCommands() {
    return {
      setPrintHiddenRange:
        (span) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(printRangeKey, span).setMeta("addToHistory", false));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<PageSpan | null>({
        key: printRangeKey,
        state: {
          init: () => null,
          apply(tr, old) {
            const meta = tr.getMeta(printRangeKey) as PageSpan | null | undefined;
            return meta !== undefined ? meta : old;
          },
        },
        props: {
          decorations(state) {
            return decorationsFor(state, printRangeKey.getState(state) ?? null);
          },
        },
      }),
    ];
  },
});

/** Decorates every page outside `span` as print-hidden. */
export function hidePagesOutsideRange(editor: Editor, span: PageSpan): void {
  editor.commands.setPrintHiddenRange(span);
}

/** Clears the print-hidden decorations hidePagesOutsideRange added. Safe to
 *  call from a cleanup path on an editor that may already be gone, or (a test
 *  double standing in for one) never had this extension to begin with. */
export function unhidePages(editor: Editor): void {
  if (editor.isDestroyed) return;
  if (typeof editor.commands.setPrintHiddenRange !== "function") return;
  editor.commands.setPrintHiddenRange(null);
}
