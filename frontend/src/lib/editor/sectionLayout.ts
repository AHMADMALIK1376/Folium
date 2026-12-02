/** Lays each section's text out at its own width.
 *
 * With one section the sheet is the page and its padding the margins, as
 * always. With several, the sheet is as wide as the widest page and every
 * top-level block is placed in its own section's text column — a node
 * decoration giving it a width, a sideways offset and, for print, the CSS
 * named page its section prints on. Decorations only: nothing in the document
 * changes, which is why a landscape section costs nothing to save.
 */
import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import {
  columns,
  geometryOfSection,
  sectionsOf,
  sectionIndexAt,
  type Section,
  type SectionSetup,
} from "./sections";

export const sectionLayoutKey = new PluginKey<{ base: SectionSetup; decorations: DecorationSet }>("sectionLayout");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    sectionLayout: {
      /** The first section's setup: the document's own page setup. */
      setSectionBase: (base: SectionSetup) => ReturnType;
    };
  }
  interface Storage {
    sectionLayout: { base: SectionSetup };
  }
}

/** The CSS named page a section prints on. */
export const pageName = (index: number) => `folium-s${index}`;

/** Every section of the document as it stands. */
export function sectionsIn(state: EditorState): Section[] {
  const plugin = sectionLayoutKey.getState(state);
  return plugin ? sectionsOf(state.doc, plugin.base) : [];
}

/** The section holding the caret, and its index. */
export function sectionAtCaret(state: EditorState): { index: number; section: Section } | null {
  const sections = sectionsIn(state);
  if (!sections.length) return null;
  const index = sectionIndexAt(sections, state.selection.head);
  return { index, section: sections[index] };
}

function decorate(state: EditorState, base: SectionSetup): DecorationSet {
  const sections = sectionsOf(state.doc, base);
  if (sections.length < 2) return DecorationSet.empty;
  const layout = columns(sections.map((s) => geometryOfSection(s.setup)));
  const decorations: Decoration[] = [];
  let index = 0;
  state.doc.forEach((node, offset) => {
    if (node.type.name === "sectionBreak") index += 1;
    // The break itself belongs to the section it ends.
    const section = node.type.name === "sectionBreak" ? index - 1 : index;
    const column = layout.columns[section];
    decorations.push(
      Decoration.node(offset, offset + node.nodeSize, {
        class: "folium-section-block",
        "data-section": String(section),
        style: `position: relative; left: ${column.left}px; width: ${column.width}px; page: ${pageName(section)}`,
      }),
    );
  });
  return DecorationSet.create(state.doc, decorations);
}

export const SectionLayout = Extension.create<{ base: SectionSetup }>({
  name: "sectionLayout",

  addOptions() {
    return { base: { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } } };
  },

  addStorage() {
    return { base: this.options.base };
  },

  addCommands() {
    return {
      setSectionBase:
        (base) =>
        ({ tr, dispatch, editor }) => {
          editor.storage.sectionLayout.base = base;
          if (dispatch) dispatch(tr.setMeta(sectionLayoutKey, base).setMeta("addToHistory", false));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin({
        key: sectionLayoutKey,
        state: {
          init: (_config, state) => ({ base: options.base, decorations: decorate(state, options.base) }),
          apply(tr, value, _old, state) {
            const base = (tr.getMeta(sectionLayoutKey) as SectionSetup | undefined) ?? value.base;
            if (base === value.base && !tr.docChanged) return value;
            return { base, decorations: decorate(state, base) };
          },
        },
        props: {
          decorations: (state) => sectionLayoutKey.getState(state)?.decorations,
        },
      }),
    ];
  },
});
