/** Reviewing suggestions (#64): finding them in the document, and accepting or
 *  rejecting them, each action one undo step.
 *
 * A suggestion is every run of text carrying one suggestion mark id. A
 * deletion followed directly by an insertion from the same author is shown as
 * one replacement ("twelve" → "ten"), and accepted or rejected as one.
 *
 *   accept an insertion  the mark comes off; the text stays
 *   accept a deletion    the text goes
 *   accept a format      the mark comes off; the formatting stays
 *   reject an insertion  the text goes
 *   reject a deletion    the mark comes off; the text stays
 *   reject a format      the formatting it added comes off, what it replaced
 *                        goes back on, and the mark comes off
 */
import type { Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Mark as PMMark, Node as PMNode, Schema } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";

import { DELETE, FORMAT, INSERT, SKIP_SUGGEST, type MarkRecord } from "./suggestions";

export type SuggestionKind = "insert" | "delete" | "format" | "replace";

type Part = { kind: "insert" | "delete" | "format"; id: string; ranges: { from: number; to: number }[]; mark: PMMark };

export type Suggestion = {
  /** Stable while the document is: the ids of the marks it is made of. */
  key: string;
  kind: SuggestionKind;
  authorId: string;
  authorName: string;
  at: string | null;
  /** Where it starts, for showing it in the text. */
  from: number;
  to: number;
  /** The text inserted, deleted, or formatted. */
  inserted: string;
  deleted: string;
  formatted: string;
  /** For a format: what it did, in words ("Bold", "Colour"). */
  formats: string[];
  /** The sentence around it. */
  context: string;
  parts: Part[];
};

const KINDS: Record<string, Part["kind"]> = { [INSERT]: "insert", [DELETE]: "delete", [FORMAT]: "format" };

const FORMAT_NAMES: Record<string, string> = {
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  strike: "Strikethrough",
  code: "Inline code",
  highlight: "Highlight",
  subscript: "Subscript",
  superscript: "Superscript",
  textStyle: "Font, size or colour",
};

/** Every suggestion in the document, in document order. */
export function suggestionsIn(doc: PMNode): Suggestion[] {
  const parts = new Map<string, Part>();
  const order: string[] = [];
  doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    for (const mark of node.marks) {
      const kind = KINDS[mark.type.name];
      if (!kind) continue;
      const id = `${kind}:${mark.attrs.id ?? `${pos}`}`;
      let part = parts.get(id);
      if (!part) {
        part = { kind, id, ranges: [], mark };
        parts.set(id, part);
        order.push(id);
      }
      const last = part.ranges[part.ranges.length - 1];
      if (last && last.to === pos) last.to = pos + node.nodeSize;
      else part.ranges.push({ from: pos, to: pos + node.nodeSize });
    }
    return false;
  });

  const list = order.map((id) => parts.get(id)!).sort((a, b) => a.ranges[0].from - b.ranges[0].from);
  const out: Suggestion[] = [];
  const used = new Set<string>();
  for (const part of list) {
    if (used.has(part.id)) continue;
    used.add(part.id);
    const group = [part];
    // A deletion with the same author's insertion right after it: a replacement.
    if (part.kind === "delete") {
      const end = part.ranges[part.ranges.length - 1].to;
      const next = list.find(
        (p) => !used.has(p.id) && p.kind === "insert" && p.ranges[0].from === end && p.mark.attrs.authorId === part.mark.attrs.authorId,
      );
      if (next) {
        used.add(next.id);
        group.push(next);
      }
    }
    out.push(describe(doc, group));
  }
  return out;
}

const textOf = (doc: PMNode, ranges: { from: number; to: number }[]) =>
  ranges.map((r) => doc.textBetween(r.from, r.to, " ")).join(" ");

function describe(doc: PMNode, group: Part[]): Suggestion {
  const first = group[0];
  const from = Math.min(...group.flatMap((p) => p.ranges.map((r) => r.from)));
  const to = Math.max(...group.flatMap((p) => p.ranges.map((r) => r.to)));
  const ins = group.find((p) => p.kind === "insert");
  const del = group.find((p) => p.kind === "delete");
  const fmt = group.find((p) => p.kind === "format");
  const kind: SuggestionKind = ins && del ? "replace" : first.kind;
  const added = ((fmt?.mark.attrs.added ?? []) as MarkRecord[]).map((r) => FORMAT_NAMES[r.type] ?? r.type);
  const removed = ((fmt?.mark.attrs.removed ?? []) as MarkRecord[]).map((r) => `No ${(FORMAT_NAMES[r.type] ?? r.type).toLowerCase()}`);
  // The sentence around it: up to 40 characters either side, in its paragraph.
  const $from = doc.resolve(from);
  const block = $from.parent;
  const start = $from.start();
  const before = block.textBetween(Math.max(0, from - start - 40), from - start, " ");
  const after = block.textBetween(Math.min(block.content.size, to - start), Math.min(block.content.size, to - start + 40), " ");
  return {
    key: group.map((p) => p.id).join("+"),
    kind,
    authorId: (first.mark.attrs.authorId as string) ?? "",
    authorName: (first.mark.attrs.authorName as string) ?? "Someone",
    at: (first.mark.attrs.at as string) ?? null,
    from,
    to,
    inserted: ins ? textOf(doc, ins.ranges) : "",
    deleted: del ? textOf(doc, del.ranges) : "",
    formatted: fmt ? textOf(doc, fmt.ranges) : "",
    formats: [...new Set([...added, ...removed])],
    context: `${from - start > 40 ? "…" : ""}${before}${doc.textBetween(from, to, " ")}${after}${to - start + 40 < block.content.size ? "…" : ""}`.trim(),
    parts: group,
  };
}

/** Accepts or rejects `items` on `tr`, all at once. */
export function resolveSuggestions(tr: Transaction, schema: Schema, items: Suggestion[], accept: boolean) {
  const insert = schema.marks[INSERT];
  const del = schema.marks[DELETE];
  const format = schema.marks[FORMAT];
  const removals: { from: number; to: number }[] = [];

  // Marks first: they move nothing.
  for (const item of items) {
    for (const part of item.parts) {
      for (const { from, to } of part.ranges) {
        if (part.kind === "insert") {
          if (accept) tr.removeMark(from, to, insert);
          else removals.push({ from, to });
        } else if (part.kind === "delete") {
          if (accept) removals.push({ from, to });
          else tr.removeMark(from, to, del);
        } else {
          if (!accept) {
            const attrs = part.mark.attrs as { added?: MarkRecord[]; removed?: MarkRecord[] };
            for (const r of attrs.added ?? []) {
              const type = schema.marks[r.type];
              if (type) tr.removeMark(from, to, type);
            }
            for (const r of attrs.removed ?? []) {
              const type = schema.marks[r.type];
              if (type) tr.addMark(from, to, type.create(r.attrs ?? {}));
            }
          }
          tr.removeMark(from, to, format);
        }
      }
    }
  }
  // Then the text that goes, last first, so earlier positions hold.
  removals.sort((a, b) => b.from - a.from);
  for (const { from, to } of removals) tr.delete(tr.mapping.map(from), tr.mapping.map(to));
  // Not a suggestion itself, whatever mode the reviewer is in.
  tr.setMeta(SKIP_SUGGEST, true);
  closeHistory(tr);
  return tr;
}

/** Accepts or rejects, as one undo step. */
export function review(editor: Editor, items: Suggestion[], accept: boolean): boolean {
  if (!items.length) return false;
  const tr = resolveSuggestions(editor.state.tr, editor.schema, items, accept);
  editor.view.dispatch(tr);
  return true;
}

/** "4 min ago", "yesterday". */
export function ago(at: string | null, now = Date.now()): string {
  if (!at) return "";
  const s = Math.round((now - Date.parse(at)) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 45) return "just now";
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (s < 3600) return rtf.format(-Math.round(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.round(s / 3600), "hour");
  return rtf.format(-Math.round(s / 86400), "day");
}

/** What a suggestion did, in words, for the list. */
export function summary(s: Suggestion): string {
  const q = (t: string) => `“${t.length > 40 ? `${t.slice(0, 38)}…` : t}”`;
  if (s.kind === "replace") return `Replaced ${q(s.deleted)} with ${q(s.inserted)}`;
  if (s.kind === "insert") return `Inserted ${q(s.inserted)}`;
  if (s.kind === "delete") return `Deleted ${q(s.deleted)}`;
  return `Formatted ${q(s.formatted)}${s.formats.length ? ` · ${s.formats.join(", ")}` : ""}`;
}
