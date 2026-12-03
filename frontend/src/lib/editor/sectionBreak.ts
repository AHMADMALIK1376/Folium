import { Node } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { TextSelection } from "@tiptap/pm/state";

import { describeSection, sectionsOf, sectionIndexAt, type SectionSetup } from "./sections";

/** A section break (next page): what follows starts a new page, in a section
 *  with its own paper and margins, which the break itself carries.
 *
 * Like the page break it is an atom at the top level. Unlike it, it holds
 * something — the next section's setup — so it round-trips through Markdown as
 * a marker with the setup spelled out: `<!-- section: a4 landscape 1 1 1 1 -->`.
 */

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    sectionBreak: {
      /** Starts a new section at the caret, on a new page, with `setup` —
       *  normally a copy of the section it splits, to be changed afterwards. */
      insertSectionBreak: (setup?: SectionSetup) => ReturnType;
      /** Changes the setup of section `index` (1 or more; section 0 is the
       *  document's own page setup and lives outside the document). */
      setSectionSetup: (index: number, setup: SectionSetup) => ReturnType;
    };
  }
}

const DEFAULT: SectionSetup = { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } };

export const SectionBreak = Node.create({
  name: "sectionBreak",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    const attr = (key: keyof SectionSetup) => ({
      default: DEFAULT[key],
      parseHTML: (el: HTMLElement) => {
        const raw = el.getAttribute(`data-${key}`);
        if (raw == null) return DEFAULT[key];
        return key === "margins" ? JSON.parse(raw) : raw;
      },
      renderHTML: (attrs: Record<string, unknown>) => ({
        [`data-${key}`]: key === "margins" ? JSON.stringify(attrs.margins) : String(attrs[key]),
      }),
    });
    return { size: attr("size"), orientation: attr("orientation"), margins: attr("margins") };
  },

  parseHTML() {
    return [{ tag: "div[data-section-break]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      {
        ...HTMLAttributes,
        "data-section-break": "",
        class: "folium-manual-break folium-section-break",
        role: "separator",
        "aria-label": `Section break: ${describeSection(node.attrs as SectionSetup)}`,
      },
      ["span", { class: "folium-manual-break-label", contenteditable: "false" }, `Section break · ${describeSection(node.attrs as SectionSetup)}`],
    ];
  },

  addCommands() {
    return {
      insertSectionBreak:
        (given) =>
        ({ state, tr, dispatch, editor }) => {
          const { $from, $to } = state.selection;
          // A copy of the section being split, unless told otherwise: a new
          // section starts as the one it came from, and changes from there.
          const base = (editor.storage as { sectionLayout?: { base: SectionSetup } }).sectionLayout?.base ?? DEFAULT;
          const sections = sectionsOf(state.doc, base);
          const setup = given ?? sections[sectionIndexAt(sections, $from.pos)].setup;
          if ($from.depth < 1 || $from.node(1) !== $from.parent) return false;
          if (!dispatch) return true;
          tr.deleteSelection();
          const $pos = tr.doc.resolve(tr.mapping.map($to.pos));
          const block = $pos.parent;
          let at: number;
          if ($pos.parentOffset === 0 && block.content.size > 0) at = $pos.before();
          else if ($pos.parentOffset === block.content.size) at = $pos.after();
          else {
            tr.split($pos.pos);
            at = tr.doc.resolve(tr.mapping.map($pos.pos)).before();
          }
          tr.insert(at, state.schema.nodes[this.name].create({ ...setup, margins: { ...setup.margins } }));
          const after = at + 1;
          if (tr.doc.resolve(after).nodeAfter == null) tr.insert(after, state.schema.nodes.paragraph.create());
          tr.setSelection(TextSelection.near(tr.doc.resolve(after + 1)));
          tr.scrollIntoView();
          dispatch(tr);
          return true;
        },

      setSectionSetup:
        (index, setup) =>
        ({ state, tr, dispatch }) => {
          const sections = sectionsOf(state.doc, DEFAULT);
          const section = sections[index];
          if (!section || index === 0) return false;
          if (dispatch) {
            // This break and no other: a section's setup is its own.
            tr.setNodeMarkup(section.from, undefined, { ...setup, margins: { ...setup.margins } });
            // One undo step of its own, like a change to the first section.
            closeHistory(tr);
            dispatch(tr);
          }
          return true;
        },
    };
  },
});

export { sectionIndexAt };
