/** Autoformat (#61): the changes the editor makes as you type, each with a
 *  name, a switch, and a way back.
 *
 * The rules themselves are TipTap's own (typing "1. " makes a numbered list),
 * unchanged. What this adds is a gate around each: before a rule fires it asks
 * whether that rule is on, and after it fires it reports which rule it was, so
 * the editor can say so — once per rule per person — with Undo and Turn off.
 *
 * The rule this exists for: every autoformat can be undone in one click. The
 * toast's Undo does it, even after more typing; Backspace straight after does
 * it too, as it always has.
 */
import { Extension, InputRule, type AnyExtension, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Mapping, ReplaceStep, type Step, type Transform } from "@tiptap/pm/transform";

import { isSuggesting } from "./suggestions";

export type AutoformatGroup = "Lists" | "Blocks" | "Text";

export type AutoformatRule = {
  id: string;
  group: AutoformatGroup;
  /** What it makes, as the settings list names it. */
  name: string;
  /** How it is typed, with the typed characters in {braces}. */
  how: string;
  /** The toast: "Changed to a numbered list". */
  changed: string;
};

/** Every rule, in the order the Preferences page lists them. The id is the
 *  TipTap extension whose rules it gates. */
export const AUTOFORMAT_RULES: AutoformatRule[] = [
  { id: "bulletList", group: "Lists", name: "Bulleted list", how: "Type {-} or {*} then a space", changed: "Changed to a bulleted list" },
  { id: "orderedList", group: "Lists", name: "Numbered list", how: "Type {1.} then a space", changed: "Changed to a numbered list" },
  { id: "taskItem", group: "Lists", name: "Checklist", how: "Type {[ ]} then a space", changed: "Changed to a checklist" },
  { id: "heading", group: "Blocks", name: "Heading", how: "Type {#}, {##} or {###} then a space", changed: "Changed to a heading" },
  { id: "blockquote", group: "Blocks", name: "Quote", how: "Type {>} then a space", changed: "Changed to a quote" },
  { id: "codeBlock", group: "Blocks", name: "Code block", how: "Type {```} then a space", changed: "Changed to a code block" },
  { id: "horizontalRule", group: "Blocks", name: "Divider line", how: "Type {---}", changed: "Changed to a divider line" },
  { id: "image", group: "Blocks", name: "Image from a link", how: "Type {![description](address)}", changed: "Changed to an image" },
  { id: "bold", group: "Text", name: "Bold", how: "Wrap text in {**} or {__}", changed: "Made bold" },
  { id: "italic", group: "Text", name: "Italic", how: "Wrap text in {*} or {_}", changed: "Made italic" },
  { id: "strike", group: "Text", name: "Strikethrough", how: "Wrap text in {~~}", changed: "Struck through" },
  { id: "code", group: "Text", name: "Inline code", how: "Wrap text in {`}", changed: "Made inline code" },
  { id: "highlight", group: "Text", name: "Highlight", how: "Wrap text in {==}", changed: "Highlighted" },
];

export const ruleById = (id: string) => AUTOFORMAT_RULES.find((r) => r.id === id) ?? null;

/** What a fired rule leaves behind to undo it: TipTap's own record of the
 *  rule's steps and the character that was typed, plus every change since. */
export type Fired = {
  rule: AutoformatRule;
  transform: Transform;
  from: number;
  to: number;
  text: string;
  /** Everything done to the document after the rule, so Undo can still find
   *  its way back after more typing. */
  since: Mapping;
  undone: boolean;
};

/** The questions a gate asks, from whoever runs the editor. Absent (in tests,
 *  in a read-only viewer), every rule is on and nothing is reported. */
export type AutoformatStorage = {
  isOn: (id: string) => boolean;
  pending: string | null;
};

function storageOf(editor: Editor): AutoformatStorage | undefined {
  return (editor.storage as unknown as Record<string, AutoformatStorage | undefined>).autoformat;
}

/** One of TipTap's rules behind a gate named `id`. */
function gate(editor: Editor, id: string, rule: InputRule): InputRule {
  return new InputRule({
    find: rule.find,
    undoable: rule.undoable,
    handler: (props) => {
      const store = storageOf(editor);
      if (store && !store.isOn(id)) return null;
      // Paused while suggesting: a list or a heading made as you type would be
      // a change Suggest mode cannot record yet.
      if (isSuggesting(props.state)) return null;
      const result = rule.handler(props);
      if (result !== null && store) store.pending = id;
      return result;
    },
  });
}

/** `extension` with each of its input rules gated as `id`. */
export function gated<T extends AnyExtension>(extension: T, id: string): T {
  return extension.extend({
    addInputRules() {
      const parent = (this as unknown as { parent?: () => InputRule[] }).parent;
      return (parent?.() ?? []).map((rule) => gate(this.editor, id, rule));
    },
  }) as T;
}

/** TipTap's record of the input rule a transaction applied, if it applied one. */
function inputRuleRecord(tr: Transaction, editor: Editor) {
  for (const plugin of editor.state.plugins) {
    if (!(plugin.spec as { isInputRules?: boolean }).isInputRules) continue;
    const meta = tr.getMeta(plugin) as { transform: Transform; from: number; to: number; text: string } | undefined;
    if (meta?.transform) return meta;
  }
  return null;
}

/** A step carried over `m`. Re-inserting what a rule removed goes before
 *  anything typed there since: the "1." goes back in front of the item's text,
 *  not after it. */
function mapStep(step: Step, m: Mapping): Step | null {
  if (step instanceof ReplaceStep && step.from === step.to) {
    const at = m.mapResult(step.from, -1);
    if (at.deleted) return null;
    return new ReplaceStep(at.pos, at.pos, step.slice);
  }
  return step.map(m);
}

/** Puts back what was typed: the rule's steps reversed, carried over anything
 *  done since, then the typed character. False when the text the rule made has
 *  since been changed past recognition (deleted, say). */
export function undoFired(editor: Editor, fired: Fired): boolean {
  if (fired.undone) return false;
  const { transform, since } = fired;
  const n = transform.steps.length;
  // The rule's steps undone, last first, each on the document it made.
  const inverted: Step[] = [];
  for (let i = n - 1; i >= 0; i--) inverted.push(transform.steps[i].invert(transform.docs[i]));

  const tr = editor.state.tr;
  const applied: Step[] = [];
  for (let j = 0; j < inverted.length; j++) {
    // From the document this inverse was made for to the one being built:
    // back through the inverses before it, forward through everything since,
    // and through the inverses already rebased, each mirroring its original.
    const m = new Mapping();
    for (let k = j - 1; k >= 0; k--) m.appendMap(inverted[k].getMap().invert());
    for (const map of since.maps) m.appendMap(map);
    for (let k = 0; k < j; k++) m.appendMap(applied[k].getMap(), j - 1 - k);
    const step = mapStep(inverted[j], m);
    if (!step || tr.maybeStep(step).failed) return false;
    applied.push(step);
  }

  // Where the typed character goes: from before the rule, forward through it,
  // everything since, and its undoing.
  const at = new Mapping();
  for (const step of transform.steps) at.appendMap(step.getMap());
  for (const map of since.maps) at.appendMap(map);
  for (let k = 0; k < applied.length; k++) at.appendMap(applied[k].getMap(), n - 1 - k);
  const from = at.map(fired.from, -1);
  // Typing into an empty selection replaced nothing: put the character in,
  // and leave anything typed after it alone.
  const to = fired.to === fired.from ? from : Math.max(from, at.map(fired.to, -1));
  if (from > tr.doc.content.size) return false;
  const marks = tr.doc.resolve(from).marks();
  if (fired.text) tr.replaceWith(from, to, editor.schema.text(fired.text, marks));
  else tr.delete(from, to);
  tr.setMeta("autoformatUndo", true);
  editor.view.dispatch(tr.scrollIntoView());
  fired.undone = true;
  return true;
}

export type AutoformatOptions = {
  isOn: (id: string) => boolean;
  /** A rule fired: what it was, and the handle Undo needs. */
  onFired: ((fired: Fired) => void) | null;
};

/** Reports each rule as it fires, and keeps what Undo needs up to date. The
 *  gates (in baseExtensions) do the asking; this answers. */
export const Autoformat = Extension.create<AutoformatOptions, AutoformatStorage & { live: Fired[] }>({
  name: "autoformat",

  addOptions() {
    return { isOn: () => true, onFired: null };
  },

  addStorage() {
    // Asked by the gates as rules fire; the answer is the editor's, read live.
    return { isOn: (id: string) => this.options.isOn(id), pending: null, live: [] };
  },

  onTransaction({ transaction }) {
    const storage = this.storage;
    // Keep every live handle's map current, before deciding about this one.
    if (transaction.docChanged) {
      for (const f of storage.live) if (!f.undone) for (const map of transaction.mapping.maps) f.since.appendMap(map);
    }
    const id = storage.pending;
    if (!id) return;
    const record = inputRuleRecord(transaction, this.editor);
    if (!record) return;
    storage.pending = null;
    const rule = ruleById(id);
    if (!rule) return;
    const fired: Fired = { rule, ...record, since: new Mapping(), undone: false };
    // A handful is plenty: a toast lives five seconds.
    storage.live = [...storage.live.filter((f) => !f.undone).slice(-4), fired];
    this.options.onFired?.(fired);
  },
});

/** The document's text, for tests. */
export const textOf = (doc: PMNode) => doc.textBetween(0, doc.content.size, "\n");
