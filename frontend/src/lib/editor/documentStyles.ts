/** The document's styles as part of the editor's state, so that changing a
 *  style is an editing step: one step of the undo history, in order with the
 *  typing around it — the same arrangement as pageSetupState.ts, and for the
 *  same reason (the styles live outside the document, in documents.styles).
 *
 * Also here: the `styleId` attribute paragraphs and headings carry when they
 * use a style other than the one their node type implies, and the commands to
 * apply a style.
 */
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Step, StepMap, StepResult, type Mappable } from "@tiptap/pm/transform";

import { DEFAULT_STYLES, isHeadingStyle, withDefaultStyles, type StyleDef, type Styles } from "./styles";

/** Sets one style (or, with `value` undefined, removes it). Changes nothing in
 *  the document: every paragraph follows its style by reference. */
export class StyleStep extends Step {
  constructor(
    readonly id: string,
    readonly value: StyleDef | undefined,
    readonly previous: StyleDef | undefined,
  ) {
    super();
  }

  apply(doc: PMNode) {
    return StepResult.ok(doc);
  }

  invert() {
    return new StyleStep(this.id, this.previous, this.value);
  }

  getMap() {
    return StepMap.empty;
  }

  map(_mapping: Mappable) {
    return this;
  }

  toJSON() {
    return { stepType: "foliumStyle", id: this.id, value: this.value, previous: this.previous };
  }

  static fromJSON(_schema: Schema, json: { id: string; value?: StyleDef; previous?: StyleDef }) {
    return new StyleStep(json.id, json.value, json.previous);
  }
}

Step.jsonID("foliumStyle", StyleStep);

export const stylesKey = new PluginKey<Styles>("documentStyles");

export function stylesIn(state: EditorState): Styles {
  return stylesKey.getState(state) ?? withDefaultStyles(null);
}

export const changesStyles = (tr: Transaction) => (tr.steps ?? []).some((step) => step instanceof StyleStep);

/** Whether a transaction did nothing but change styles or other settings kept
 *  outside the document: not a content change to save. */
export const onlyStyles = (tr: Transaction) =>
  (tr.steps?.length ?? 0) > 0 && tr.steps.every((step) => step instanceof StyleStep);

/** Transactions that came from a collaborator's change, not from this person. */
export const REMOTE_STYLES = "foliumRemoteStyles";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    documentStyles: {
      /** Replaces the styles with `next`: one undo step for the lot, unless
       *  `history` is false. Only the styles that differ become steps. */
      setStyles: (next: Styles, options?: { history?: boolean; remote?: boolean }) => ReturnType;
      /** Gives the selected paragraphs style `id`. */
      applyStyle: (id: string) => ReturnType;
    };
  }
}

/** The `styleId` a paragraph or heading carries when its style is not the one
 *  its node type implies. Part of the schema (baseExtensions), so every reader
 *  of a document knows it; the state and commands are DocumentStyles. */
export const StyleAttribute = Extension.create({
  name: "styleAttribute",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          styleId: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-style"),
            renderHTML: (attrs: Record<string, unknown>) => (attrs.styleId ? { "data-style": attrs.styleId } : {}),
          },
        },
      },
    ];
  },

});

export const DocumentStyles = Extension.create<{ initial: Styles }>({
  name: "documentStyles",

  addOptions() {
    return { initial: withDefaultStyles(null) };
  },

  addCommands() {
    return {
      setStyles:
        (next, options = {}) =>
        ({ state, tr, dispatch }) => {
          const current = stylesKey.getState(state) ?? {};
          const ids = new Set([...Object.keys(current), ...Object.keys(next)]);
          const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
          const changed = [...ids].filter((id) => !same(current[id], next[id]));
          if (!changed.length) return false;
          if (dispatch) {
            for (const id of changed) tr.step(new StyleStep(id, next[id], current[id]));
            if (options.remote) tr.setMeta(REMOTE_STYLES, true);
            if (options.history === false || options.remote) tr.setMeta("addToHistory", false);
            else closeHistory(tr);
            dispatch(tr);
          }
          return true;
        },

      applyStyle:
        (id) =>
        ({ chain, state }) => {
          // The built-in headings are heading nodes, so outlines, the contents
          // list and Markdown keep knowing them; Normal is a plain paragraph.
          // Any other style rides on whichever of the two the text already is.
          const heading = /^heading([1-3])$/.exec(id);
          if (heading) {
            return chain()
              .setNode("heading", { level: Number(heading[1]) as 1 | 2 | 3 })
              .updateAttributes("heading", { styleId: null })
              .run();
          }
          if (id === "normal") {
            return chain().setNode("paragraph").updateAttributes("paragraph", { styleId: null }).run();
          }
          // Title, Subtitle and Caption are paragraphs; a style of the author's
          // own stays on whatever the text already is.
          const type =
            !(id in DEFAULT_STYLES) && state.selection.$from.parent.type.name === "heading" ? "heading" : "paragraph";
          if (type === "paragraph") return chain().setNode("paragraph").updateAttributes("paragraph", { styleId: id }).run();
          return chain().updateAttributes("heading", { styleId: id }).run();
        },
    };
  },

  addProseMirrorPlugins() {
    const initial = this.options.initial;
    return [
      new Plugin<Styles>({
        key: stylesKey,
        state: {
          init: () => initial,
          apply(tr, value) {
            if (!changesStyles(tr)) return value;
            const next = { ...value };
            for (const step of tr.steps) {
              if (!(step instanceof StyleStep)) continue;
              if (step.value === undefined) delete next[step.id];
              else next[step.id] = step.value;
            }
            return next;
          },
        },
      }),
    ];
  },
});

export { isHeadingStyle };
