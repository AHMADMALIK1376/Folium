import { Node } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";

/** A manual page break: whatever follows it starts on a new page.
 *
 * An atom with no content and no attributes, like the table of contents — it
 * says "a new page starts here" and nothing else, so it round-trips through
 * Markdown as a bare `<!-- pagebreak -->` marker and comes back as precisely
 * itself.
 *
 * On screen it is a dashed line labelled "Page break", in both views: in page
 * view the pagination extension also starts a new page after it, and in
 * continuous view the line is the only sign of it. In print the line goes and a
 * forced break takes its place (globals.css).
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageBreak: {
      /** Inserts a page break and puts the caret on the new page. */
      insertPageBreak: () => ReturnType;
    };
  }
}

export const PageBreak = Node.create({
  name: "pageBreak",

  group: "block",
  atom: true,
  // Selectable so it can be removed like anything else: arrow onto it, or click
  // it, and Delete or Backspace takes it out.
  selectable: true,
  draggable: false,

  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },

  renderHTML() {
    return [
      "div",
      { "data-page-break": "", class: "folium-manual-break", role: "separator", "aria-label": "Page break" },
      ["span", { class: "folium-manual-break-label", contenteditable: "false" }, "Page break"],
    ];
  },

  addCommands() {
    return {
      insertPageBreak:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from, $to } = state.selection;
          const type = state.schema.nodes[this.name];
          const paragraph = state.schema.nodes.paragraph;
          // Only between blocks at the top level, where a page can actually
          // start. Inside a table cell or a list item a "new page" has no
          // meaning a reader would recognise.
          if ($from.depth < 1 || $from.node(1) !== $from.parent) return false;
          if (!dispatch) return true;

          tr.deleteSelection();
          const $pos = tr.doc.resolve(tr.mapping.map($to.pos));
          const block = $pos.parent;
          // Split the paragraph at the caret, as Word does: the text after the
          // caret moves to the new page. At the very start or end of a block
          // the break goes before or after it whole.
          let at: number;
          if ($pos.parentOffset === 0 && block.content.size > 0) {
            at = $pos.before();
          } else if ($pos.parentOffset === block.content.size) {
            at = $pos.after();
          } else {
            tr.split($pos.pos);
            at = tr.mapping.map($pos.pos);
            // `at` is now inside the second half; the boundary is just before it.
            at = tr.doc.resolve(at).before();
          }
          tr.insert(at, type.create());
          const after = at + 1;
          // A break with nothing after it would start a page that cannot be
          // typed on. Make sure there is a block there to hold the caret.
          if (tr.doc.resolve(after).nodeAfter == null) tr.insert(after, paragraph.create());
          tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
          tr.scrollIntoView();
          dispatch(tr);
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Enter": () => this.editor.commands.insertPageBreak(),
    };
  },
});
