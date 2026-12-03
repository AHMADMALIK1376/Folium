import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { baseExtensions } from "./extensions";
import { lossyFormattingIn } from "./lossy";
import {
  chipLabel,
  chipState,
  listAt,
  listById,
  listsOf,
  ListNumbering,
  previousList,
  type PastedList,
} from "./listNumbering";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make(content: JSONContent[], onPastedList: ((l: PastedList) => void) | null = null) {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), ListNumbering.configure({ onPastedList })],
    content: { type: "doc", content },
  });
  editors.push(e);
  return e;
}

const item = (text: string): JSONContent => ({
  type: "listItem",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
const ol = (attrs: Record<string, unknown>, ...items: string[]): JSONContent => ({
  type: "orderedList",
  attrs,
  content: items.map(item),
});
const p = (text: string): JSONContent => ({ type: "paragraph", content: [{ type: "text", text }] });

/** Each list's numbers as the page shows them: "1-3", "4-5". */
const shown = (e: Editor) => listsOf(e.state.doc).map((l) => `${l.node.attrs.start}-${l.node.attrs.start + l.node.childCount - 1}`);

/** jsdom has no ClipboardEvent; ProseMirror only needs an event to pass on. */
const paste = (e: Editor, html: string) => e.view.pasteHTML(html, new Event("paste") as ClipboardEvent);

/** Caret into an empty paragraph: the n-th one, counting from 0. */
function caretInEmpty(e: Editor, n = 0) {
  let at = -1;
  let seen = 0;
  e.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "paragraph" && node.childCount === 0 && seen++ === n) at = pos;
  });
  e.commands.setTextSelection(at + 1);
}
const empty: JSONContent = { type: "paragraph" };

/** Caret into the list whose first item reads `text`. */
function caretIn(e: Editor, text: string) {
  let at = -1;
  e.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text === text) at = pos;
  });
  e.commands.setTextSelection(at + 1);
}

describe("list numbering", () => {
  it("leaves every list at its own start: opening a document renumbers nothing", () => {
    const e = make([ol({}, "a", "b", "c"), p("x"), ol({}, "d", "e")]);
    expect(shown(e)).toEqual(["1-3", "1-2"]);
  });

  it("continues a list from the one above, as one undo step", () => {
    const e = make([ol({}, "a", "b", "c"), p("x"), ol({}, "d", "e")]);
    caretIn(e, "d");
    expect(chipLabel(chipState(listAt(e.state)!))).toBe("Restarts · 1");

    expect(e.commands.continueList()).toBe(true);
    expect(shown(e)).toEqual(["1-3", "4-5"]);
    expect(chipLabel(chipState(listAt(e.state)!))).toBe("Continues · 4");

    e.commands.undo();
    expect(shown(e)).toEqual(["1-3", "1-2"]);
  });

  it("restarts, and starts at any number", () => {
    const e = make([ol({}, "a", "b", "c"), p("x"), ol({}, "d", "e")]);
    caretIn(e, "d");
    e.commands.continueList();
    e.commands.restartList();
    expect(shown(e)).toEqual(["1-3", "1-2"]);
    e.commands.restartList(5);
    expect(shown(e)).toEqual(["1-3", "5-6"]);
    expect(chipLabel(chipState(listAt(e.state)!))).toBe("Starts at · 5");
    expect(e.commands.restartList(-1)).toBe(false);
  });

  it("follows its source when the source grows: that is what continuing means", () => {
    const e = make([ol({}, "a", "b", "c"), p("x"), ol({}, "d")]);
    caretIn(e, "d");
    e.commands.continueList();
    caretIn(e, "c");
    e.commands.splitListItem("listItem");
    expect(shown(e)).toEqual(["1-4", "5-5"]);
  });

  it("has nothing to continue when no list is above", () => {
    const e = make([p("x"), ol({}, "a")]);
    caretIn(e, "a");
    expect(previousList(e.state.doc, listAt(e.state)!.pos)).toBeNull();
    expect(e.commands.continueList()).toBe(false);
  });

  it("keeps a list's numbers when the list it continued is deleted", () => {
    const e = make([ol({}, "a", "b", "c"), p("x"), ol({}, "d", "e")]);
    caretIn(e, "d");
    e.commands.continueList();
    const first = listsOf(e.state.doc)[0];
    e.commands.deleteRange({ from: first.pos, to: first.pos + first.node.nodeSize });
    expect(shown(e)).toEqual(["4-5"]);
    expect(chipLabel(chipState(listAt(e.state)!))).toBe("Starts at · 4");
  });

  it("scenario: paste a list between two lists, then restart it at 5", () => {
    const pasted = vi.fn();
    const e = make([ol({}, "a", "b", "c"), empty, ol({}, "d", "e")], pasted);
    caretIn(e, "d");
    e.commands.continueList();
    expect(shown(e)).toEqual(["1-3", "4-5"]);

    // Paste a three-item list into the empty paragraph between them.
    caretInEmpty(e);
    paste(e, "<ol><li><p>p1</p></li><li><p>p2</p></li><li><p>p3</p></li></ol>");

    // Nothing renumbered: the pasted list keeps its own numbers, and the list
    // below still continues the first one, not the paste.
    expect(shown(e)).toEqual(["1-3", "1-3", "4-5"]);
    expect(pasted).toHaveBeenCalledWith(expect.objectContaining({ first: 1, last: 3, continueAt: 4 }));

    const { listId } = pasted.mock.calls[0][0] as PastedList;
    e.commands.restartList(5, listById(e.state.doc, listId)!.pos);
    expect(shown(e)).toEqual(["1-3", "5-7", "4-5"]);
  });

  it("gives a pasted copy of a list its own identity", () => {
    const e = make([ol({ listId: "la" }, "a"), empty, ol({ continueFrom: "la", start: 2 }, "b")]);
    caretInEmpty(e);
    paste(e, '<ol data-list-id="la" data-continues="lz" start="9"><li><p>copy</p></li></ol>');
    const lists = listsOf(e.state.doc);
    expect(lists.map((l) => l.node.attrs.listId).filter((id) => id === "la")).toHaveLength(1);
    expect(lists[1].node.attrs.continueFrom).toBeNull();
    expect(lists[1].node.attrs.start).toBe(9);
    expect(shown(e)).toEqual(["1-1", "9-9", "2-2"]);
  });

  it("the paste's Continue joins the pasted list to the one above", () => {
    const pasted = vi.fn();
    const e = make([ol({}, "a", "b", "c"), p("x"), empty], pasted);
    caretInEmpty(e);
    paste(e, "<ol><li><p>p1</p></li></ol>");
    const { listId } = pasted.mock.calls[0][0] as PastedList;
    e.commands.continueList(listById(e.state.doc, listId)!.pos);
    expect(shown(e)).toEqual(["1-3", "4-4"]);
  });

  it("is named before a Markdown export drops the link", () => {
    const e = make([ol({}, "a"), p("x"), ol({}, "b")]);
    expect(lossyFormattingIn(e.getJSON())).not.toContain("list continuation");
    caretIn(e, "b");
    e.commands.continueList();
    expect(lossyFormattingIn(e.getJSON())).toContain("list continuation");
  });
});
