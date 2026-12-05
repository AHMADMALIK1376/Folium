import { Node, mergeAttributes } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import type { Node as PMNode } from "@tiptap/pm/model";

import { ListOfCaptionsView } from "@/components/editor/ListOfCaptionsView";

/** Captions for figures and tables, numbered the way the table of contents and
 *  bookmarks are: by reading the document, not by storing a count anyone could
 *  forget to update.
 *
 * A caption is an ordinary editable block (`<p data-caption="figure">`), not an
 * atom — the author types the words, same as any paragraph. What makes it a
 * caption rather than a paragraph is the label and number in front of it,
 * "Figure 3: ", and that is drawn by CSS (`globals.css`'s counter rules),
 * exactly the way numbered headings already are (`styles.ts`). Nothing about
 * "which number is this" is stored anywhere: delete a figure above this one and
 * every number after it updates itself, because the browser is counting, not
 * reading a cached value.
 *
 * The list of figures/tables block (below) cannot rely on CSS counters the same
 * way, because it renders outside the document's own flow — its entries are a
 * summary of captions elsewhere, not the captions themselves — so it reads the
 * numbers out with `captionsIn`, the plain function both the Markdown exporter
 * and the list view call.
 */

export type CaptionKind = "figure" | "table";

export const CAPTION_KINDS: readonly CaptionKind[] = ["figure", "table"];

function isCaptionKind(value: unknown): value is CaptionKind {
  return value === "figure" || value === "table";
}

export interface CaptionEntry {
  kind: CaptionKind;
  /** 1-based, in document order, counted separately per kind. */
  number: number;
  text: string;
  pos: number;
}

/** Every caption in the document, numbered in document order.
 *
 * A figure and a table count separately — the third figure caption is "Figure
 * 3" even if two tables came before it — which is also how Word numbers them
 * and how the "auto-numbering" rule in #78 reads.
 */
export function captionsIn(doc: PMNode): CaptionEntry[] {
  const found: CaptionEntry[] = [];
  const counts: Record<CaptionKind, number> = { figure: 0, table: 0 };

  doc.descendants((node, pos) => {
    if (node.type.name !== "caption") return true;
    const kind = isCaptionKind(node.attrs.kind) ? node.attrs.kind : "figure";
    counts[kind] += 1;
    found.push({ kind, number: counts[kind], text: node.textContent.trim(), pos });
    return false;
  });

  return found;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    caption: {
      insertCaption: (kind: CaptionKind) => ReturnType;
    };
    listOfCaptions: {
      insertListOfCaptions: (kind: CaptionKind) => ReturnType;
    };
  }
}

export const Caption = Node.create({
  name: "caption",

  group: "block",
  content: "inline*",

  addAttributes() {
    return {
      kind: {
        default: "figure" as CaptionKind,
        parseHTML: (element) => (element.getAttribute("data-caption") === "table" ? "table" : "figure"),
        renderHTML: (attributes) => ({ "data-caption": attributes.kind }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "p[data-caption]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["p", mergeAttributes(HTMLAttributes, { class: "folium-caption" }), 0];
  },

  addCommands() {
    return {
      insertCaption:
        (kind: CaptionKind) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { kind } }),
    };
  },
});

/** A list of figures or a list of tables, drawn from the document each time it
 *  renders. Holds nothing of its own, for the same reason the table of
 *  contents does not: there is nothing here the document's captions do not
 *  already contain.
 */
export const ListOfCaptions = Node.create({
  name: "listOfCaptions",

  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      kind: {
        default: "figure" as CaptionKind,
        parseHTML: (element) => (element.getAttribute("data-list-of") === "table" ? "table" : "figure"),
        renderHTML: (attributes) => ({ "data-list-of": attributes.kind }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-list-of]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes), ""];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ListOfCaptionsView);
  },

  addCommands() {
    return {
      insertListOfCaptions:
        (kind: CaptionKind) =>
        ({ commands }) =>
          commands.insertContent({ type: this.name, attrs: { kind } }),
    };
  },
});
