import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";
import { ago, review, suggestionsIn, summary } from "./review";
import { DELETE, FORMAT, INSERT, Suggestions, type SuggestionAuthor } from "./suggestions";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

const DANA: SuggestionAuthor = { id: "u-dana", name: "Dana" };
const SAM: SuggestionAuthor = { id: "u-sam", name: "Sam" };

function make(text = "The work runs for twelve weeks from the signed order.") {
  let author = DANA;
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), Suggestions.configure({ author: () => author })],
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] as JSONContent[] },
  });
  editors.push(e);
  e.commands.setSuggesting(true);
  return { e, as: (a: SuggestionAuthor) => (author = a) };
}

function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}
function select(e: Editor, text: string) {
  let at = -1;
  e.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text!.includes(text)) at = pos + node.text!.indexOf(text);
  });
  e.commands.setTextSelection({ from: at, to: at + text.length });
}
const del = (e: Editor) => e.view.dispatch(e.state.tr.deleteSelection());
const text = (e: Editor) => e.state.doc.textContent;
const count = (e: Editor, name: string) => {
  let n = 0;
  e.state.doc.descendants((node) => {
    if (node.marks.some((m) => m.type.name === name)) n++;
  });
  return n;
};

/** Dana replaces "twelve", deletes "signed ", bolds "order"; Sam inserts. */
function scene() {
  const { e, as } = make();
  select(e, "twelve");
  type(e, "ten");
  select(e, "signed ");
  del(e);
  select(e, "order");
  e.commands.toggleBold();
  as(SAM);
  e.commands.setTextSelection(e.state.doc.content.size - 1);
  type(e, " Soon");
  e.commands.setSuggesting(false);
  return e;
}

describe("finding suggestions", () => {
  it("lists them in order, a deletion and insertion together as a replacement", () => {
    const e = scene();
    const list = suggestionsIn(e.state.doc);
    expect(list.map((s) => [s.kind, s.authorName])).toEqual([
      ["replace", "Dana"],
      ["delete", "Dana"],
      ["format", "Dana"],
      ["insert", "Sam"],
    ]);
    expect(list.map(summary)).toEqual([
      "Replaced “twelve” with “ten”",
      "Deleted “signed ”",
      "Formatted “order” · Bold",
      "Inserted “ Soon”",
    ]);
    expect(list[0].context).toContain("runs for twelveten weeks");
  });

  it("says when, plainly", () => {
    const now = Date.parse("2026-12-03T10:10:00Z");
    expect(ago("2026-12-03T10:06:00Z", now)).toBe("4 minutes ago");
    expect(ago("2026-12-03T10:09:50Z", now)).toBe("just now");
    expect(ago(null)).toBe("");
  });
});

describe("accepting and rejecting", () => {
  it("accepts each kind as it should", () => {
    const e = scene();
    review(e, suggestionsIn(e.state.doc), true);
    expect(text(e)).toBe("The work runs for ten weeks from the order. Soon");
    expect([count(e, INSERT), count(e, DELETE), count(e, FORMAT)]).toEqual([0, 0, 0]);
    expect(count(e, "bold")).toBe(1);
  });

  it("rejects each kind as it should, reverting the formatting", () => {
    const e = scene();
    review(e, suggestionsIn(e.state.doc), false);
    expect(text(e)).toBe("The work runs for twelve weeks from the signed order.");
    expect([count(e, INSERT), count(e, DELETE), count(e, FORMAT), count(e, "bold")]).toEqual([0, 0, 0, 0]);
  });

  it("one at a time leaves the rest", () => {
    const e = scene();
    const [replace] = suggestionsIn(e.state.doc);
    review(e, [replace], false);
    expect(text(e)).toContain("for twelve weeks");
    expect(suggestionsIn(e.state.doc)).toHaveLength(3);
  });

  it("scenario: accept all by one author, then undo — one step", () => {
    const e = scene();
    const byDana = suggestionsIn(e.state.doc).filter((s) => s.authorName === "Dana");
    expect(byDana).toHaveLength(3);
    const before = JSON.stringify(e.getJSON());
    review(e, byDana, true);
    expect(text(e)).toBe("The work runs for ten weeks from the order. Soon");
    expect(suggestionsIn(e.state.doc).map((s) => s.authorName)).toEqual(["Sam"]);
    e.commands.undo();
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });

  it("is not itself recorded as a suggestion, even in Suggest mode", () => {
    const e = scene();
    e.commands.setSuggesting(true);
    review(e, suggestionsIn(e.state.doc), true);
    expect([count(e, INSERT), count(e, DELETE), count(e, FORMAT)]).toEqual([0, 0, 0]);
  });

  it("reverts a colour change to the colour it replaced", () => {
    const { e } = make();
    e.commands.setSuggesting(false);
    select(e, "twelve");
    e.commands.setColor("#1f7a4d");
    e.commands.setSuggesting(true);
    select(e, "twelve");
    e.commands.setColor("#d41f26");
    review(e, suggestionsIn(e.state.doc), false);
    let colour = "";
    e.state.doc.descendants((n) => {
      const m = n.marks.find((mk) => mk.type.name === "textStyle");
      if (m) colour = m.attrs.color as string;
    });
    expect(colour).toBe("#1f7a4d");
  });
});
