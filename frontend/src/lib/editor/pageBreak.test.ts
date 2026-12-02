import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
});

const p = (text: string): JSONContent => ({
  type: "paragraph",
  attrs: { textAlign: null },
  content: text ? [{ type: "text", text }] : [],
});

function make(content: JSONContent[]) {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: baseExtensions({ withHistory: true }),
    content: { type: "doc", content },
  });
  return editor;
}

const types = (e: Editor) => (e.getJSON().content ?? []).map((n) => n.type);
const texts = (e: Editor) =>
  (e.getJSON().content ?? []).map((n) => (n.content?.[0] as { text?: string } | undefined)?.text ?? "");

describe("insertPageBreak", () => {
  it("splits a paragraph at the caret, so the rest starts the new page", () => {
    const e = make([p("before after")]);
    e.commands.setTextSelection(7); // after "before"
    e.commands.insertPageBreak();

    expect(types(e)).toEqual(["paragraph", "pageBreak", "paragraph"]);
    expect(texts(e)).toEqual(["before", "", " after"]);
  });

  it("puts the caret at the start of the new page", () => {
    const e = make([p("one"), p("two")]);
    e.commands.setTextSelection(4); // end of "one"
    e.commands.insertPageBreak();
    e.commands.insertContent("X");

    expect(texts(e)).toEqual(["one", "", "Xtwo"]);
  });

  it("leaves a paragraph to type in when the break is the last thing", () => {
    // A manual break always starts a new page: there has to be something on it
    // to hold the caret.
    const e = make([p("only")]);
    e.commands.setTextSelection(5);
    e.commands.insertPageBreak();

    expect(types(e)).toEqual(["paragraph", "pageBreak", "paragraph"]);
    expect(e.state.selection.$from.parent.type.name).toBe("paragraph");
    expect(e.state.selection.from).toBe(e.state.doc.content.size - 1);
  });

  it("goes before a block when the caret is at its start", () => {
    const e = make([p("one"), p("two")]);
    e.commands.setTextSelection(6); // start of "two"
    e.commands.insertPageBreak();

    expect(types(e)).toEqual(["paragraph", "pageBreak", "paragraph"]);
    expect(texts(e)).toEqual(["one", "", "two"]);
  });

  it("is not offered inside a list item or a table cell", () => {
    const e = make([
      { type: "bulletList", content: [{ type: "listItem", content: [p("item")] }] },
    ]);
    e.commands.setTextSelection(4);

    expect(e.can().insertPageBreak()).toBe(false);
  });

  it("can be removed again, like any other block", () => {
    const e = make([p("one"), { type: "pageBreak" }, p("two")]);
    // The caret at the start of "two": one Backspace takes the break out and
    // leaves both paragraphs as they were.
    e.commands.setTextSelection(e.state.doc.content.size - 4);
    e.commands.keyboardShortcut("Backspace");

    expect(types(e)).toEqual(["paragraph", "paragraph"]);
    expect(texts(e)).toEqual(["one", "two"]);
  });

  it("can be selected and deleted", () => {
    const e = make([p("one"), { type: "pageBreak" }, p("two")]);
    e.commands.setNodeSelection(5);
    e.commands.keyboardShortcut("Delete");

    expect(types(e)).toEqual(["paragraph", "paragraph"]);
  });
});

describe("the page break in HTML", () => {
  it("is drawn as a labelled separator and parsed back as itself", () => {
    const e = make([p("one"), { type: "pageBreak" }, p("two")]);
    const html = e.getHTML();

    expect(html).toContain('data-page-break=""');
    expect(html).toContain('aria-label="Page break"');

    const again = make([]);
    again.commands.setContent(html);
    expect(types(again)).toEqual(["paragraph", "pageBreak", "paragraph"]);
  });
});
