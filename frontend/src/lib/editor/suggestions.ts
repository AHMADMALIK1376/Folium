/** Suggestions (#62): edits recorded as proposals, not made.
 *
 * Three marks, stored in the document's content like any other, so they save,
 * restore with a version and travel through collaboration with nothing extra:
 *
 *   suggestionInsert  text someone proposes adding
 *   suggestionDelete  text someone proposes removing (still there, struck)
 *   suggestionFormat  formatting someone proposes, with what it replaced
 *
 * Three types rather than one with a kind, because a mark type holds one value
 * per character: text that is both inserted and then made bold needs an
 * insert and a format at once.
 *
 * Each carries who (id and name), when, and an id shared by one run of
 * typing, so the review panel (#64) can accept or reject a run as one.
 *
 * In Suggest mode every edit is rewritten as it happens (appendTransaction):
 * typed text gains an insert mark, deleted text is put back with a delete
 * mark, and a formatting change gains a format mark. Deleting your own
 * suggested text removes it for real, as Word does.
 */
import { Extension, Mark, mergeAttributes } from "@tiptap/core";
import type { Mark as PMMark, MarkType, Node as PMNode, Schema } from "@tiptap/pm/model";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { AddMarkStep, Mapping, RemoveMarkStep, ReplaceStep, type Step } from "@tiptap/pm/transform";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

import { cursorColor } from "@/lib/collab/color";

export const INSERT = "suggestionInsert";
export const DELETE = "suggestionDelete";
export const FORMAT = "suggestionFormat";
export const SUGGESTION_MARKS = [INSERT, DELETE, FORMAT];

export type SuggestionAuthor = { id: string; name: string };

/** A formatting mark as a format suggestion records it. */
export type MarkRecord = { type: string; attrs?: Record<string, unknown> };

/** Marks that are formatting: what a format suggestion records. Links,
 *  bookmarks and suggestions themselves are not. */
const FORMATTING = new Set(["bold", "italic", "underline", "strike", "code", "highlight", "subscript", "superscript", "textStyle"]);

/** Consecutive typing within this long joins the same suggestion. */
const JOIN_MS = 5 * 60 * 1000;

const newId = () => `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// ------------------------------------------------------------------ marks

function suggestionMark(name: string, tag: string, kind: "insert" | "delete" | "format") {
  return Mark.create({
    name,
    // Typing beside a suggestion does not join it: only Suggest mode adds
    // these, to exactly what it changed.
    inclusive: false,
    // Above the formatting marks, so it wraps them in the HTML.
    priority: 1100,
    excludes: name,

    addAttributes() {
      return {
        id: { default: null, parseHTML: (el) => el.getAttribute("data-id") },
        authorId: { default: null, parseHTML: (el) => el.getAttribute("data-author-id") },
        authorName: { default: null, parseHTML: (el) => el.getAttribute("data-author") },
        at: { default: null, parseHTML: (el) => el.getAttribute("data-at") },
        ...(kind === "format"
          ? {
              added: { default: [], parseHTML: (el) => parseJson(el.getAttribute("data-added")) },
              removed: { default: [], parseHTML: (el) => parseJson(el.getAttribute("data-removed")) },
            }
          : {}),
      };
    },

    parseHTML() {
      return [{ tag: `${tag}[data-suggestion="${kind}"]` }];
    },

    renderHTML({ mark }) {
      const a = mark.attrs;
      const verb = kind === "insert" ? "Inserted" : kind === "delete" ? "Deleted" : "Formatted";
      return [
        tag,
        mergeAttributes({
          "data-suggestion": kind,
          "data-id": a.id,
          "data-author-id": a.authorId,
          "data-author": a.authorName,
          "data-at": a.at,
          ...(kind === "format" ? { "data-added": JSON.stringify(a.added ?? []), "data-removed": JSON.stringify(a.removed ?? []) } : {}),
          class: `folium-suggestion folium-suggestion-${kind}`,
          // What a screen reader and a hover say: "Inserted by Dana".
          title: `${verb} by ${a.authorName ?? "someone"}`,
          style: `--folium-author: ${authorColour(a.authorId ?? "")}`,
        }),
        0,
      ];
    },
  });
}

function parseJson(raw: string | null): unknown[] {
  try {
    const v = JSON.parse(raw ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export const SuggestionInsert = suggestionMark(INSERT, "ins", "insert");
export const SuggestionDelete = suggestionMark(DELETE, "del", "delete");
export const SuggestionFormat = suggestionMark(FORMAT, "span", "format");

/** A colour per author: the same one their caret has in collaboration. */
export const authorColour = (id: string) => cursorColor(id);

// --------------------------------------------------------- the recording

/** Transactions to leave alone: collaborators' (their client recorded them),
 *  undo and redo, and Folium's own bookkeeping. */
export const SKIP_SUGGEST = "foliumSkipSuggest";

const skip = (tr: Transaction) =>
  tr.getMeta(SKIP_SUGGEST) || tr.getMeta("y-sync$") || tr.getMeta("history$") || tr.getMeta("isUndo") || tr.getMeta("isRedo");

type Ctx = { author: SuggestionAuthor; now: string; schema: Schema };

const ofAuthor = (mark: PMMark | undefined, author: SuggestionAuthor) => !!mark && mark.attrs.authorId === author.id;

/** The insert or delete mark to put on a run at `pos`, joining the suggestion
 *  beside it when it is the same author's and recent. */
function runMark(doc: PMNode, type: MarkType, pos: number, end: number, ctx: Ctx): PMMark {
  const near = [pos > 0 ? doc.resolve(pos).nodeBefore : null, end < doc.content.size ? doc.resolve(end).nodeAfter : null];
  for (const node of near) {
    const mark = node?.marks.find((m) => m.type === type);
    if (mark && ofAuthor(mark, ctx.author) && mark.attrs.at && Date.parse(ctx.now) - Date.parse(mark.attrs.at) < JOIN_MS) {
      return type.create({ ...mark.attrs });
    }
  }
  return type.create({ id: newId(), authorId: ctx.author.id, authorName: ctx.author.name, at: ctx.now });
}

/** `fragment` with own insertions taken out (deleting what you proposed just
 *  removes it) and a delete mark on every other piece of text. */
function markDeleted(fragment: Fragment, mark: PMMark, ctx: Ctx): Fragment {
  const out: PMNode[] = [];
  fragment.forEach((node) => {
    if (node.isText) {
      const own = node.marks.find((m) => m.type.name === INSERT);
      if (own && ofAuthor(own, ctx.author)) return;
      // Already struck by someone: keep theirs.
      if (node.marks.some((m) => m.type.name === DELETE)) out.push(node);
      else out.push(node.mark(mark.addToSet(node.marks)));
    } else if (node.isLeaf) {
      // An image or a break: kept, but not markable here.
      out.push(node);
    } else {
      out.push(node.copy(markDeleted(node.content, mark, ctx)));
    }
  });
  return Fragment.from(out);
}

const hasText = (fragment: Fragment) => {
  let found = false;
  fragment.descendants((n) => {
    if (n.isText) found = true;
    return !found;
  });
  return found;
};

/** Rewrites what `steps` did as suggestions, on `tr` (built on the state the
 *  steps produced). Exported for tests. */
export function recordSuggestions(
  tr: Transaction,
  steps: { step: Step; before: PMNode; record?: boolean }[],
  selectionBefore: number,
  ctx: Ctx,
): boolean {
  const insertType = ctx.schema.marks[INSERT];
  const deleteType = ctx.schema.marks[DELETE];
  const formatType = ctx.schema.marks[FORMAT];
  // From each step's result to the final document, then through `tr`.
  const after = (k: number) => {
    const m = new Mapping();
    for (let j = k + 1; j < steps.length; j++) m.appendMap(steps[j].step.getMap());
    return m;
  };
  let changed = false;
  let caret: number | null = null;

  steps.forEach(({ step, before, record = true }, k) => {
    // Collaborators' steps, undo and redo still move positions; nothing is
    // recorded for them.
    if (!record) return;
    const later = after(k);
    const map = (pos: number, assoc = 1) => tr.mapping.map(later.map(pos, assoc), assoc);

    if (step instanceof ReplaceStep) {
      const s = step as unknown as { from: number; to: number; slice: Slice };
      // The whole document replaced is a load (setContent, a restore), not an edit.
      if (s.from === 0 && s.to === before.content.size) return;
      // What was typed: marked as inserted (and never as deleted).
      if (s.slice.size && hasText(s.slice.content)) {
        const from = map(s.from, -1);
        const to = map(s.from + s.slice.size, 1);
        if (to > from) {
          tr.removeMark(from, to, deleteType);
          tr.addMark(from, to, runMark(tr.doc, insertType, from, to, ctx));
          changed = true;
        }
      }
      // What was removed: put back, struck.
      if (s.to > s.from) {
        const removed = before.slice(s.from, s.to);
        if (hasText(removed.content)) {
          const at = map(s.from, -1);
          const mark = runMark(tr.doc, deleteType, at, at, ctx);
          const content = markDeleted(removed.content, mark, ctx);
          const back = new Slice(content, removed.openStart, removed.openEnd);
          if (back.size && hasText(content)) {
            tr.step(new ReplaceStep(at, at, back));
            changed = true;
            // A plain deletion: Backspace leaves the caret before what it
            // struck, Delete after it. Typing over a selection leaves it
            // after what was typed, where it already is.
            if (!s.slice.size) caret = selectionBefore >= s.to ? at : at + back.size;
          }
        }
      }
    } else if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) {
      const s = step as unknown as { from: number; to: number; mark: PMMark };
      if (!FORMATTING.has(s.mark.type.name)) return;
      const from = map(s.from, 1);
      const to = map(s.to, -1);
      if (to <= from) return;
      // Formatting your own inserted text is part of the insertion.
      let allOwn = true;
      tr.doc.nodesBetween(from, to, (n) => {
        if (n.isText && !ofAuthor(n.marks.find((m) => m.type === insertType), ctx.author)) allOwn = false;
      });
      if (allOwn) return;
      const added: MarkRecord[] = step instanceof AddMarkStep ? [{ type: s.mark.type.name, attrs: s.mark.attrs }] : [];
      // What it replaced, from the text before: the old textStyle, or the mark taken off.
      const removed: MarkRecord[] = [];
      before.nodesBetween(s.from, s.to, (n) => {
        if (!n.isText) return;
        const old = n.marks.find((m) => m.type === s.mark.type);
        if (old && !removed.some((r) => JSON.stringify(r.attrs) === JSON.stringify(old.attrs))) {
          removed.push({ type: old.type.name, attrs: old.attrs });
        }
      });
      // Joined with a format suggestion of the same author already on the text.
      let prior: PMMark | undefined;
      tr.doc.nodesBetween(from, to, (n) => {
        prior ??= n.marks.find((m) => m.type === formatType && ofAuthor(m, ctx.author));
      });
      const merge = (a: MarkRecord[], b: MarkRecord[]) => {
        const seen = new Set(a.map((r) => JSON.stringify(r)));
        return [...a, ...b.filter((r) => !seen.has(JSON.stringify(r)))];
      };
      tr.addMark(
        from,
        to,
        formatType.create({
          id: prior?.attrs.id ?? newId(),
          authorId: ctx.author.id,
          authorName: ctx.author.name,
          at: ctx.now,
          added: merge(prior?.attrs.added ?? [], added),
          removed: merge(prior?.attrs.removed ?? [], removed),
        }),
      );
      changed = true;
    }
  });

  if (caret != null) {
    const pos = Math.max(0, Math.min(caret, tr.doc.content.size));
    try {
      tr.setSelection(TextSelection.near(tr.doc.resolve(pos)));
    } catch {
      // A position that is no longer a text position: leave the selection.
    }
  }
  return changed;
}

// ---------------------------------------------------------------- the mode

export const suggestKey = new PluginKey<{ on: boolean }>("suggestMode");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    suggestions: {
      /** Turns Suggest mode on or off for this editor. */
      setSuggesting: (on: boolean) => ReturnType;
    };
  }
}

export const isSuggesting = (state: EditorState) => !!suggestKey.getState(state)?.on;

export type SuggestionsOptions = {
  /** Who is suggesting. */
  author: () => SuggestionAuthor;
  /** The clock, for tests. */
  now: () => Date;
};

/** Suggest mode, and the margin bar beside paragraphs with suggestions. */
export const Suggestions = Extension.create<SuggestionsOptions>({
  name: "suggestions",

  addOptions() {
    return { author: () => ({ id: "anonymous", name: "Someone" }), now: () => new Date() };
  },

  addCommands() {
    return {
      setSuggesting:
        (on) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(suggestKey, { on }).setMeta("addToHistory", false));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin<{ on: boolean }>({
        key: suggestKey,
        state: {
          init: () => ({ on: false }),
          apply: (tr, value) => (tr.getMeta(suggestKey) as { on: boolean } | undefined) ?? value,
        },
        appendTransaction: (trs, oldState, newState) => {
          if (!suggestKey.getState(newState)?.on) return null;
          const steps: { step: Step; before: PMNode; record: boolean }[] = [];
          for (const t of trs) {
            const record = t.docChanged && !skip(t);
            t.steps.forEach((step, i) => steps.push({ step, before: t.docs[i], record }));
          }
          if (!steps.some((s) => s.record)) return null;
          const tr = newState.tr;
          const ctx = { author: options.author(), now: options.now().toISOString(), schema: newState.schema };
          const changed = recordSuggestions(tr, steps, oldState.selection.from, ctx);
          return changed ? tr.setMeta(SKIP_SUGGEST, true) : null;
        },
        props: {
          decorations: (state) => marginBars(state.doc),
        },
      }),
    ];
  },
});

/** An author-coloured bar beside each paragraph holding a suggestion. */
function marginBars(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let author: string | null = null;
    node.forEach((child) => {
      const m = child.marks.find((mk) => SUGGESTION_MARKS.includes(mk.type.name));
      if (m && !author) author = (m.attrs.authorId as string) ?? "";
    });
    if (author != null) {
      decos.push(
        Decoration.node(pos, pos + node.nodeSize, {
          class: "folium-has-suggestion",
          style: `--folium-author: ${authorColour(author)}`,
        }),
      );
    }
    return false;
  });
  return DecorationSet.create(doc, decos);
}
