import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { prosemirrorJSONToYDoc, yDocToProsemirrorJSON } from "@tiptap/y-tiptap";

import { baseExtensions } from "./extensions";
import { lossyFormattingIn } from "./lossy";
import { DELETE, FORMAT, INSERT, isSuggesting, isSuggestLocked, recordable, Suggestions, type SuggestionAuthor } from "./suggestions";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

const DANA: SuggestionAuthor = { id: "u-dana", name: "Dana" };
const SAM: SuggestionAuthor = { id: "u-sam", name: "Sam" };

function make(content: JSONContent[] | JSONContent = [p("The work runs for twelve weeks.")], who = DANA) {
  let author = who;
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...baseExtensions({ withHistory: true }),
      Suggestions.configure({ author: () => author, now: () => new Date("2026-12-03T10:00:00Z") }),
    ],
    content: Array.isArray(content) ? { type: "doc", content } : content,
  });
  editors.push(e);
  e.commands.setSuggesting(true);
  return { e, as: (next: SuggestionAuthor) => (author = next) };
}
function p(text: string): JSONContent {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}

/** Backspace and Delete as a browser does them: one character, natively. */
function backspace(e: Editor, times = 1) {
  for (let i = 0; i < times; i++) {
    const { from, to, empty } = e.state.selection;
    e.view.dispatch(empty ? e.state.tr.delete(from - 1, from) : e.state.tr.deleteSelection());
  }
}
function del(e: Editor, times = 1) {
  for (let i = 0; i < times; i++) {
    const { from } = e.state.selection;
    e.view.dispatch(e.state.tr.delete(from, from + 1));
  }
}

/** The text with suggestions shown: [+inserted+] and [-deleted-]. */
function shown(e: Editor) {
  let out = "";
  e.state.doc.descendants((node) => {
    if (node.isBlock && out) out += node.isTextblock ? "\n" : "";
    if (!node.isText) return true;
    const ins = node.marks.some((m) => m.type.name === INSERT);
    const del = node.marks.some((m) => m.type.name === DELETE);
    out += ins ? `[+${node.text}+]` : del ? `[-${node.text}-]` : node.text;
    return false;
  });
  return out.replace(/\+\]\[\+/g, "").replace(/-\]\[-/g, "");
}

const marksOf = (e: Editor, name: string) => {
  const found: Record<string, unknown>[] = [];
  e.state.doc.descendants((n) => {
    for (const m of n.marks) if (m.type.name === name) found.push(m.attrs);
  });
  return found;
};

/** Caret just after the first occurrence of `text`. */
function after(e: Editor, text: string) {
  let at = -1;
  e.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text) + text.length;
  });
  e.commands.setTextSelection(at);
}
function select(e: Editor, text: string) {
  after(e, text);
  const to = e.state.selection.from;
  e.commands.setTextSelection({ from: to - text.length, to });
}

describe("suggestion marks", () => {
  it("are off until Suggest mode is on: a plain edit is a plain edit", () => {
    const { e } = make();
    e.commands.setSuggesting(false);
    expect(isSuggesting(e.state)).toBe(false);
    after(e, "twelve");
    type(e, "!");
    expect(shown(e)).toBe("The work runs for twelve! weeks.");
  });

  it("record typing as an insertion, with who and when", () => {
    const { e } = make();
    after(e, "twelve");
    type(e, " full");
    expect(shown(e)).toBe("The work runs for twelve[+ full+] weeks.");
    const [mark] = marksOf(e, INSERT);
    expect(mark).toMatchObject({ authorId: "u-dana", authorName: "Dana", at: "2026-12-03T10:00:00.000Z" });
    // One run of typing is one suggestion.
    expect(new Set(marksOf(e, INSERT).map((m) => m.id)).size).toBe(1);
  });

  it("record Backspace as a deletion: the text stays, struck, and the caret moves on", () => {
    const { e } = make();
    after(e, "twelve");
    backspace(e, 6);
    expect(shown(e)).toBe("The work runs for [-twelve-] weeks.");
    // The caret is before what it struck, ready to strike more.
    backspace(e);
    expect(shown(e)).toBe("The work runs for[- twelve-] weeks.");
  });

  it("record Delete forward too, moving the caret past what it struck", () => {
    const { e } = make();
    after(e, "for ");
    del(e, 6);
    expect(shown(e)).toBe("The work runs for [-twelve-] weeks.");
  });

  it("record typing over a selection as a deletion and an insertion", () => {
    const { e } = make();
    select(e, "twelve");
    type(e, "ten");
    expect(shown(e)).toBe("The work runs for [-twelve-][+ten+] weeks.");
  });

  it("remove your own suggested text for real when you delete it", () => {
    const { e } = make();
    after(e, "twelve");
    type(e, " full");
    backspace(e, 5);
    expect(shown(e)).toBe("The work runs for twelve weeks.");
    expect(marksOf(e, DELETE)).toEqual([]);
  });

  it("strike someone else's suggested text rather than remove it", () => {
    const { e, as } = make();
    after(e, "twelve");
    type(e, " full");
    as(SAM);
    backspace(e, 5);
    expect(marksOf(e, INSERT)).toHaveLength(1);
    expect(marksOf(e, DELETE)[0]).toMatchObject({ authorName: "Sam" });
  });

  it("record formatting with what it replaced, so it can be undone on reject", () => {
    const { e } = make();
    select(e, "twelve");
    e.commands.toggleBold();
    expect(marksOf(e, "bold")).toHaveLength(1);
    const [f] = marksOf(e, FORMAT);
    expect(f).toMatchObject({ authorName: "Dana", added: [{ type: "bold" }], removed: [] });

    e.commands.setColor("#d41f26");
    const [g] = marksOf(e, FORMAT);
    expect(g.id).toBe(f.id);
    expect((g.added as { type: string }[]).map((r) => r.type)).toEqual(["bold", "textStyle"]);
  });

  it("does not record formatting of your own insertion separately", () => {
    const { e } = make();
    after(e, "twelve");
    type(e, " full");
    select(e, " full");
    e.commands.toggleItalic();
    expect(marksOf(e, FORMAT)).toEqual([]);
  });

  it("undo takes back the edit and its suggestion together", () => {
    const { e } = make();
    after(e, "twelve");
    type(e, " full");
    e.commands.undo();
    expect(shown(e)).toBe("The work runs for twelve weeks.");
  });

  it("joins a deletion across paragraphs, keeping both paragraphs", () => {
    const { e } = make([p("First line"), p("Second line")]);
    let from = -1;
    let to = -1;
    e.state.doc.descendants((n, pos) => {
      if (n.isText && n.text === "First line") from = pos + 6;
      if (n.isText && n.text === "Second line") to = pos + 6;
    });
    e.commands.setTextSelection({ from, to });
    backspace(e);
    expect(shown(e)).toBe("First [-line-]\n[-Second-] line");
  });
});

describe("suggestions survive", () => {
  it("saving and loading the JSON", () => {
    const { e } = make();
    after(e, "twelve");
    type(e, " full");
    select(e, "weeks");
    backspace(e);
    const json = e.getJSON();
    const { e: again } = make(json);
    expect(shown(again)).toBe(shown(e));
    expect(marksOf(again, INSERT)[0]).toEqual(marksOf(e, INSERT)[0]);
  });

  it("the HTML (paste and print)", () => {
    const { e } = make();
    select(e, "twelve");
    type(e, "ten");
    const html = e.getHTML();
    expect(html).toContain('<del data-suggestion="delete"');
    expect(html).toContain('<ins data-suggestion="insert"');
    const { e: again } = make();
    again.commands.setContent(html);
    expect(shown(again)).toBe("The work runs for [-twelve-][+ten+] weeks.");
  });

  it("a round trip through Yjs, as collaboration stores it", () => {
    const { e } = make();
    select(e, "twelve");
    type(e, "ten");
    e.commands.toggleBold();
    const ydoc = prosemirrorJSONToYDoc(e.schema, e.getJSON(), "default");
    const copy = new Y.Doc();
    Y.applyUpdate(copy, Y.encodeStateAsUpdate(ydoc));
    const json = yDocToProsemirrorJSON(copy, "default");
    const { e: again } = make(json);
    expect(shown(again)).toBe(shown(e));
    expect(marksOf(again, DELETE)[0]).toEqual(marksOf(e, DELETE)[0]);
  });

  it("is named before a Markdown export", () => {
    const { e } = make();
    expect(lossyFormattingIn(e.getJSON())).not.toContain("suggestions");
    after(e, "twelve");
    type(e, "!");
    expect(lossyFormattingIn(e.getJSON())).toContain("suggestions");
  });
});

describe("counting words", () => {
  it("leaves struck text out, as the server does", async () => {
    const { statisticsOf } = await import("./document");
    const { e } = make();
    select(e, "twelve");
    type(e, "ten");
    expect(statisticsOf(e.state.doc).words).toBe(6);
    expect(e.state.doc.textContent).toContain("twelve");
  });
});

/** A real keydown, as the browser sends it: keyboardShortcut() replays only a
 *  transaction's steps, and switching a mode has none. */
const press = (e: Editor, key: string, mods: KeyboardEventInit = {}) =>
  e.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...mods }));
const ctrlShiftE = (e: Editor) => press(e, "e", { ctrlKey: true, shiftKey: true });

describe("Suggest mode controls (#63)", () => {
  it("Ctrl+Shift+E turns it on and off, and no longer centres text", () => {
    const { e } = make();
    e.commands.setSuggesting(false);
    after(e, "twelve");
    ctrlShiftE(e);
    expect(isSuggesting(e.state)).toBe(true);
    expect(e.state.doc.firstChild!.attrs.textAlign).toBeNull();
    ctrlShiftE(e);
    expect(isSuggesting(e.state)).toBe(false);
  });

  it("locked on for someone who may only suggest", () => {
    const e = new Editor({
      element: document.createElement("div"),
      extensions: [...baseExtensions({ withHistory: true }), Suggestions.configure({ author: () => DANA, locked: true })],
      content: { type: "doc", content: [p("Text")] },
    });
    editors.push(e);
    expect(isSuggesting(e.state)).toBe(true);
    expect(isSuggestLocked(e.state)).toBe(true);
    expect(e.commands.setSuggesting(false)).toBe(false);
    ctrlShiftE(e);
    expect(isSuggesting(e.state)).toBe(true);
  });

  it("refuses, rather than makes, what it cannot record: a new paragraph, a join, a heading", () => {
    const refused = vi.fn();
    const e = new Editor({
      element: document.createElement("div"),
      extensions: [...baseExtensions({ withHistory: true }), Suggestions.configure({ author: () => DANA, onRefused: refused })],
      content: { type: "doc", content: [p("First"), p("Second")] },
    });
    editors.push(e);
    e.commands.setSuggesting(true);
    const before = JSON.stringify(e.getJSON());
    e.commands.setTextSelection(3);
    e.commands.splitBlock();
    e.commands.setNode("heading", { level: 2 });
    e.view.dispatch(e.state.tr.delete(6, 8)); // the boundary between them
    expect(JSON.stringify(e.getJSON())).toBe(before);
    expect(refused).toHaveBeenCalledTimes(3);
    // Text and formatting still go through, as suggestions.
    type(e, "x");
    expect(marksOf(e, INSERT)).toHaveLength(1);
  });

  it("pauses autoformat while suggesting", async () => {
    const { Autoformat } = await import("./autoformat");
    const e = new Editor({
      element: document.createElement("div"),
      extensions: [...baseExtensions({ withHistory: true }), Suggestions.configure({ author: () => DANA }), Autoformat],
      content: { type: "doc", content: [{ type: "paragraph" }] },
    });
    editors.push(e);
    e.commands.setSuggesting(true);
    type(e, "1. ");
    expect(e.getJSON().content?.[0].type).toBe("paragraph");
    expect(marksOf(e, INSERT)).toHaveLength(1);
  });

  it("recordable: inline text yes, blocks no", () => {
    const { e } = make();
    e.commands.setSuggesting(false);
    const inline = e.state.tr.insertText("x", 2);
    expect(recordable(inline)).toBe(true);
    const block = e.state.tr.insert(0, e.schema.nodes.paragraph.create());
    expect(recordable(block)).toBe(false);
  });
});
