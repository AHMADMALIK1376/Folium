/** Numbered lists that continue or restart, and only when someone says so.
 *
 * The rule this exists for: numbering never changes unless the person asks.
 * So every numbered list says what it starts at, in its `start` attribute, and
 * that is the number drawn — on screen, on paper and in the Markdown export.
 * A list that continues another names it, by the other list's `listId`, in
 * `continueFrom`; its `start` then follows that list's last number, and only
 * that list's. Pasting a list between the two, or adding one anywhere else,
 * changes nothing, because nothing points at it.
 *
 * Choosing Continue, Restart or Start at is the only way the link is made or
 * broken, and each is one undo step. A pasted list keeps the numbers it had
 * and is never linked to anything; the paste toast offers Continue instead.
 */
import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode, Slice } from "@tiptap/pm/model";
import { Fragment, Slice as PMSlice } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";

export const LIST = "orderedList";

/** A numbered list as the chip and the commands see it. */
export type ListInfo = {
  pos: number;
  node: PMNode;
  /** Nesting: lists only continue lists at the same depth. */
  depth: number;
  start: number;
  /** The number its last item shows. */
  last: number;
  /** The list it continues, when that list is still in the document above it. */
  source: number | null;
};

export const newListId = () => `l${Math.random().toString(36).slice(2, 10)}`;

/** Every numbered list in the document, in order, with the start each one
 *  should show: its own, or for a continuing list one past its source's last. */
export function listsOf(doc: PMNode): ListInfo[] {
  const lists: ListInfo[] = [];
  const byId = new Map<string, ListInfo>();
  doc.descendants((node, pos) => {
    if (node.type.name !== LIST) return true;
    const depth = doc.resolve(pos).depth;
    const from = node.attrs.continueFrom as string | null;
    const src = from ? byId.get(from) : undefined;
    const start = src ? src.last + 1 : Number(node.attrs.start) || 1;
    const info: ListInfo = {
      pos,
      node,
      depth,
      start,
      last: start + node.childCount - 1,
      source: src ? src.pos : null,
    };
    lists.push(info);
    const id = node.attrs.listId as string | null;
    // The first list with an id is the one it names; a split list's second
    // half carries a copy, which the sync below clears.
    if (id && !byId.has(id)) byId.set(id, info);
    return true;
  });
  return lists;
}

/** The innermost numbered list around the selection. */
export function listAt(state: EditorState): ListInfo | null {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    if ($from.node(d).type.name === LIST) {
      const pos = $from.before(d);
      return listsOf(state.doc).find((l) => l.pos === pos) ?? null;
    }
  }
  return null;
}

/** The list a list could carry on from: the nearest numbered list above it at
 *  the same depth, or null when there is none. */
export function previousList(doc: PMNode, pos: number): ListInfo | null {
  const lists = listsOf(doc);
  const at = lists.find((l) => l.pos === pos);
  if (!at) return null;
  const before = lists.filter((l) => l.pos + l.node.nodeSize <= pos && l.depth === at.depth);
  return before.length ? before[before.length - 1] : null;
}

export type ChipState =
  | { kind: "continues"; start: number }
  | { kind: "restarts"; start: 1 }
  | { kind: "starts"; start: number };

/** What the chip says about a list. */
export function chipState(list: ListInfo): ChipState {
  if (list.source != null) return { kind: "continues", start: list.start };
  if (list.start === 1) return { kind: "restarts", start: 1 };
  return { kind: "starts", start: list.start };
}

export function chipLabel(state: ChipState): string {
  if (state.kind === "continues") return `Continues · ${state.start}`;
  if (state.kind === "restarts") return "Restarts · 1";
  return `Starts at · ${state.start}`;
}

/** Ids pasted lists must not keep: a copy of a list is a new list. */
function freshLists(fragment: Fragment): Fragment {
  const out: PMNode[] = [];
  fragment.forEach((node) => {
    let next = node.copy(freshLists(node.content));
    if (node.type.name === LIST) {
      next = node.type.create({ ...node.attrs, listId: newListId(), continueFrom: null }, next.content, node.marks);
    }
    out.push(next);
  });
  return Fragment.from(out);
}

export function freshSlice(slice: Slice): Slice {
  return new PMSlice(freshLists(slice.content), slice.openStart, slice.openEnd);
}

/** Starts that have drifted from what their links say, and ids a split list
 *  copied: the fixes, as steps on `tr`. Returns whether it changed anything. */
export function syncLists(tr: Transaction): boolean {
  let changed = false;
  const seen = new Set<string>();
  for (const list of listsOf(tr.doc)) {
    const attrs = { ...list.node.attrs };
    let dirty = false;
    const id = attrs.listId as string | null;
    if (id) {
      if (seen.has(id)) {
        attrs.listId = null;
        dirty = true;
      } else seen.add(id);
    }
    if (list.source != null && attrs.start !== list.start) {
      attrs.start = list.start;
      dirty = true;
    }
    if (dirty) {
      tr.setNodeMarkup(list.pos, undefined, attrs);
      changed = true;
    }
  }
  return changed;
}

/** A pasted numbered list, for the toast. */
export type PastedList = { listId: string; first: number; last: number; continueAt: number | null };

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    listNumbering: {
      /** Continues the list at `pos` (default: the caret's) from the list above. */
      continueList: (pos?: number) => ReturnType;
      /** Restarts the list at `pos` at `start` (default 1). */
      restartList: (start?: number, pos?: number) => ReturnType;
    };
  }
}

/** `start`, `listId` and `continueFrom` on a numbered list. Part of the
 *  schema (baseExtensions); the behaviour is ListNumbering. */
export const ListNumberingAttributes = Extension.create({
  name: "listNumberingAttributes",

  addGlobalAttributes() {
    return [
      {
        types: [LIST],
        attributes: {
          listId: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-list-id"),
            renderHTML: (attrs: Record<string, unknown>) => (attrs.listId ? { "data-list-id": attrs.listId } : {}),
          },
          continueFrom: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-continues"),
            renderHTML: (attrs: Record<string, unknown>) =>
              attrs.continueFrom ? { "data-continues": attrs.continueFrom } : {},
          },
        },
      },
    ];
  },
});

const key = new PluginKey("listNumbering");

const listAtPos = (state: EditorState, pos?: number) =>
  pos == null ? listAt(state) : (listsOf(state.doc).find((l) => l.pos === pos) ?? null);

export const ListNumbering = Extension.create<{ onPastedList: ((list: PastedList) => void) | null }>({
  name: "listNumbering",

  addOptions() {
    return { onPastedList: null };
  },

  addCommands() {
    return {
      continueList:
        (pos) =>
        ({ state, tr, dispatch }) => {
          const list = listAtPos(state, pos);
          if (!list) return false;
          const source = previousList(state.doc, list.pos);
          if (!source) return false;
          if (dispatch) {
            let id = source.node.attrs.listId as string | null;
            if (!id) {
              id = newListId();
              tr.setNodeMarkup(source.pos, undefined, { ...source.node.attrs, listId: id });
            }
            tr.setNodeMarkup(list.pos, undefined, {
              ...list.node.attrs,
              continueFrom: id,
              start: source.last + 1,
            });
            closeHistory(tr);
            dispatch(tr);
          }
          return true;
        },

      restartList:
        (start = 1, pos) =>
        ({ state, tr, dispatch }) => {
          const list = listAtPos(state, pos);
          if (!list || !Number.isInteger(start) || start < 0 || start > 9999) return false;
          if (dispatch) {
            tr.setNodeMarkup(list.pos, undefined, { ...list.node.attrs, continueFrom: null, start });
            closeHistory(tr);
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    // The ids given to the lists of the paste in progress, read once by the
    // view update that follows it. Per editor, and synchronous: a paste and
    // its update happen in one turn.
    let pasted: Set<string> | null = null;
    return [
      new Plugin({
        key,
        props: {
          // A copy of a list is a new list, with its own numbers. A list
          // dragged to another place is the same list, and keeps its id.
          transformPasted: (slice, view) => {
            if (view.dragging?.move) return slice;
            const out = freshSlice(slice);
            const ids = new Set<string>();
            out.content.descendants((node) => {
              if (node.type.name === LIST && node.attrs.listId) ids.add(node.attrs.listId as string);
              return true;
            });
            pasted = ids.size ? ids : null;
            return out;
          },
        },
        appendTransaction: (transactions, _old, state) => {
          if (!transactions.some((t) => t.docChanged)) return null;
          // A collaborator's client keeps its own lists in step; doing it here
          // too would write the same change twice.
          if (transactions.every((t) => t.getMeta("y-sync$"))) return null;
          const tr = state.tr;
          if (!syncLists(tr)) return null;
          return tr;
        },
        view: () => ({
          update: (view, prev) => {
            if (!pasted || view.state.doc === prev.doc) return;
            const ids = pasted;
            pasted = null;
            const found = listsOf(view.state.doc).find((l) => ids.has(l.node.attrs.listId as string));
            if (!found || !options.onPastedList) return;
            const above = previousList(view.state.doc, found.pos);
            options.onPastedList({
              listId: found.node.attrs.listId as string,
              first: found.start,
              last: found.last,
              continueAt: above ? above.last + 1 : null,
            });
          },
        }),
      }),
    ];
  },
});

/** Finds a list by id: where the toast's Continue applies, wherever the list
 *  has moved to since. */
export function listById(doc: PMNode, id: string): ListInfo | null {
  return listsOf(doc).find((l) => l.node.attrs.listId === id) ?? null;
}

