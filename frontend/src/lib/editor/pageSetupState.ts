/** The document's page setup as part of the editor's state, so that changing
 *  it is an editing step like any other — undone with Ctrl+Z, in order with
 *  the typing around it.
 *
 * The setup is stored outside the document (the page_setup column), so a
 * change to it changes nothing in the document itself. It travels as a step
 * of its own: one that leaves the document as it is and records which part of
 * the setup it set, from what, to what. ProseMirror's history keeps steps and
 * undoes them by inverting them, so undoing one sets the part back — and only
 * that part, which is why a step names a path rather than holding the whole
 * setup: undoing a margin change must not also undo a header typed since.
 */
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode, Schema } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Step, StepMap, StepResult, type Mappable } from "@tiptap/pm/transform";

import type { PageSetup } from "./pageSetup";

type Path = string[];

function getAt(value: unknown, path: Path): unknown {
  return path.reduce<unknown>((v, key) => (v && typeof v === "object" ? (v as Record<string, unknown>)[key] : undefined), value);
}

function setAt<T>(value: T, path: Path, next: unknown): T {
  if (path.length === 0) return next as T;
  const [key, ...rest] = path;
  const base = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const child = setAt(base[key], rest, next);
  const copy = { ...base };
  if (child === undefined) delete copy[key];
  else copy[key] = child;
  return copy as T;
}

/** Sets one part of the page setup. Changes nothing in the document. */
export class PageSetupStep extends Step {
  constructor(
    readonly path: Path,
    readonly value: unknown,
    readonly previous: unknown,
  ) {
    super();
  }

  apply(doc: PMNode) {
    return StepResult.ok(doc);
  }

  invert() {
    return new PageSetupStep(this.path, this.previous, this.value);
  }

  getMap() {
    return StepMap.empty;
  }

  map(_mapping: Mappable) {
    return this;
  }

  toJSON() {
    return { stepType: "foliumPageSetup", path: this.path, value: this.value, previous: this.previous };
  }

  static fromJSON(_schema: Schema, json: { path: Path; value: unknown; previous: unknown }) {
    return new PageSetupStep(json.path, json.value, json.previous);
  }
}

Step.jsonID("foliumPageSetup", PageSetupStep);

export const pageSetupKey = new PluginKey<PageSetup>("pageSetup");

/** The page setup as the editor holds it now. */
export function pageSetupIn(state: EditorState): PageSetup | undefined {
  return pageSetupKey.getState(state);
}

/** Whether a transaction did nothing but change the page setup — which must
 *  not be saved as a change to the document's content. */
export function onlyPageSetup(tr: Transaction): boolean {
  return (tr.steps?.length ?? 0) > 0 && tr.steps.every((step) => step instanceof PageSetupStep);
}

/** Whether a transaction changed the page setup at all. */
export const changesPageSetup = (tr: Transaction) => (tr.steps ?? []).some((step) => step instanceof PageSetupStep);

/** Every part that differs between two setups, as paths to set. Headers and
 *  footers go one level further down, so a checkbox and the text of a header
 *  are separate parts. */
export function differences(before: PageSetup, after: PageSetup): { path: Path; value: unknown; previous: unknown }[] {
  const out: { path: Path; value: unknown; previous: unknown }[] = [];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const key of ["size", "orientation", "margins"] as const) {
    if (!same(before[key], after[key])) out.push({ path: [key], value: after[key], previous: before[key] });
  }
  const hfBefore = before.header_footer as Record<string, unknown> | undefined;
  const hfAfter = after.header_footer as Record<string, unknown> | undefined;
  if (!hfBefore || !hfAfter) {
    if (!same(hfBefore, hfAfter)) out.push({ path: ["header_footer"], value: hfAfter, previous: hfBefore });
  } else {
    for (const key of new Set([...Object.keys(hfBefore), ...Object.keys(hfAfter)])) {
      if (!same(hfBefore[key], hfAfter[key])) {
        out.push({ path: ["header_footer", key], value: hfAfter[key], previous: hfBefore[key] });
      }
    }
  }
  return out;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pageSetupState: {
      /** Changes the page setup to `next` in one step of the undo history —
       *  or, with `history: false`, outside it (a header being typed, whose
       *  own little editor has the undo for that). */
      changePageSetup: (next: PageSetup, options?: { history?: boolean }) => ReturnType;
    };
  }
}

export const PageSetupState = Extension.create<{ initial: PageSetup }>({
  name: "pageSetupState",

  addOptions() {
    return { initial: { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } } };
  },

  addCommands() {
    return {
      changePageSetup:
        (next, options = {}) =>
        ({ state, tr, dispatch }) => {
          const current = pageSetupKey.getState(state);
          if (!current) return false;
          const changes = differences(current, next);
          if (changes.length === 0) return false;
          if (dispatch) {
            for (const change of changes) tr.step(new PageSetupStep(change.path, change.value, change.previous));
            if (options.history === false) tr.setMeta("addToHistory", false);
            // A step of its own: not merged with the typing before it.
            else closeHistory(tr);
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const initial = this.options.initial;
    return [
      new Plugin<PageSetup>({
        key: pageSetupKey,
        state: {
          init: () => initial,
          apply(tr, value) {
            let next = value;
            for (const step of tr.steps) {
              if (step instanceof PageSetupStep) next = setAt(next, step.path, step.value);
            }
            return next;
          },
        },
      }),
    ];
  },
});

export { getAt };
