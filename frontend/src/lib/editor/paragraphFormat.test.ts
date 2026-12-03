import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";
import { lossyFormattingIn } from "./lossy";
import {
  cleanFormat,
  formatCss,
  formatOf,
  ParagraphFormat,
  parseTabStops,
  sharedFormat,
  tabWidths,
} from "./paragraphFormat";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make(content: JSONContent[]) {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), ParagraphFormat],
    content: { type: "doc", content },
  });
  editors.push(e);
  return e;
}
const p = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({
  type: "paragraph",
  attrs,
  content: text ? [{ type: "text", text }] : undefined,
});
const first = (e: Editor) => formatOf(e.state.doc.firstChild!);

describe("paragraph format attributes", () => {
  it("leaves an untouched paragraph with none: old documents look the same", () => {
    const e = make([p("Plain")]);
    expect(Object.values(first(e)).every((v) => v === null)).toBe(true);
    expect(e.getHTML()).toBe("<p>Plain</p>");
  });

  it("draws and reads back indents, spacing, line spacing and stops", () => {
    const e = make([p("x")]);
    e.commands.setParagraphFormat({
      indentLeft: 0.5,
      indentFirst: -0.25,
      indentRight: 1,
      spaceBefore: 12,
      spaceAfter: 6,
      lineHeight: 1.5,
      tabStops: [{ pos: 4.67, align: "decimal" }, { pos: 2.5, align: "left" }],
    });
    // The CSS, as formatCss writes it into the style attribute. (jsdom folds
    // four margins into one shorthand, in the wrong order, so the element's
    // own style cannot be read back here; a browser keeps them apart.)
    const css = formatCss(first(e));
    for (const part of ["margin-left: 0.5in", "margin-right: 1in", "text-indent: -0.25in", "margin-top: 12pt", "margin-bottom: 6pt", "line-height: 1.5"]) {
      expect(css).toContain(part);
    }
    expect((e.view.dom.firstElementChild as HTMLElement).getAttribute("data-tabs")).toBe("2.5:left,4.67:decimal");

    // Read back, as a paste or an HTML import would.
    const again = make([]);
    again.commands.setContent('<p style="margin-left: 0.5in; text-indent: -0.25in; line-height: 1.5" data-tabs="2.5:left,4.67:decimal">x</p>');
    expect(first(again)).toMatchObject({ indentLeft: 0.5, indentFirst: -0.25, lineHeight: 1.5, tabStops: first(e).tabStops });
    again.commands.setContent('<p style="margin-top: 12pt">x</p>');
    expect(first(again).spaceBefore).toBe(12);
  });

  it("is one undo step for the whole selection", () => {
    const e = make([p("a"), p("b")]);
    e.commands.selectAll();
    e.commands.setParagraphFormat({ lineHeight: 2, spaceAfter: 0 });
    expect(sharedFormat(e.state).lineHeight).toBe(2);
    e.commands.undo();
    expect(sharedFormat(e.state).lineHeight).toBeNull();
  });

  it("bounds what it is given", () => {
    expect(cleanFormat({ lineHeight: 12, spaceBefore: -5, indentLeft: 40, indentFirst: 0 })).toEqual({
      lineHeight: 3,
      spaceBefore: 0,
      indentLeft: 6,
      indentFirst: null,
    });
    expect(parseTabStops("1:left,nonsense,2:weird")).toEqual([
      { pos: 1, align: "left" },
      { pos: 2, align: "left" },
    ]);
  });

  it("names itself before a Markdown export drops it", () => {
    const e = make([p("x")]);
    expect(lossyFormattingIn(e.getJSON())).toEqual([]);
    e.commands.setParagraphFormat({ spaceAfter: 6 });
    expect(lossyFormattingIn(e.getJSON())).toContain("paragraph spacing and indents");
    e.commands.setParagraphFormat({ tabStops: [{ pos: 1, align: "left" }] });
    expect(lossyFormattingIn(e.getJSON())).toContain("tab stops");
  });
});

describe("indent and Tab", () => {
  it("indents and outdents by half an inch, never past the edge", () => {
    const e = make([p("x")]);
    e.commands.indentParagraph(0.5);
    e.commands.indentParagraph(0.5);
    expect(first(e).indentLeft).toBe(1);
    e.commands.indentParagraph(-0.5);
    e.commands.indentParagraph(-0.5);
    e.commands.indentParagraph(-0.5);
    expect(first(e).indentLeft).toBeNull();
  });

  it("Tab at the start of a paragraph indents it; inside a line it types a tab", () => {
    const e = make([p("Phase")]);
    e.commands.setTextSelection(1);
    e.commands.keyboardShortcut("Tab");
    expect(first(e).indentLeft).toBe(0.5);
    e.commands.setTextSelection(6);
    e.commands.keyboardShortcut("Tab");
    expect(e.state.doc.textContent).toBe("Phase\t");
    e.commands.setTextSelection(1);
    e.commands.keyboardShortcut("Shift-Tab");
    expect(first(e).indentLeft).toBeNull();
  });

  it("leaves lists their own Tab: it nests the item", () => {
    const e = make([
      {
        type: "bulletList",
        content: ["a", "b"].map((t) => ({ type: "listItem", content: [p(t)] })),
      },
    ]);
    e.commands.setTextSelection(e.state.doc.content.size - 3);
    e.commands.keyboardShortcut("Tab");
    expect(JSON.stringify(e.getJSON())).toContain('"bulletList","content":[{"type":"listItem"');
    expect(e.state.doc.textContent).toBe("ab");
  });

  it("Esc then Tab leaves the document instead", () => {
    const e = make([p("x")]);
    e.commands.setTextSelection(2);
    e.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    e.commands.keyboardShortcut("Tab");
    expect(e.state.doc.textContent).toBe("x");
    // Only the next Tab: typing again brings Tab back.
    e.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    e.commands.keyboardShortcut("Tab");
    expect(e.state.doc.textContent).toBe("x\t");
  });
});

describe("tab widths", () => {
  const IN = 96;
  it("goes to the next half inch with no stops", () => {
    // "ab" is 30px wide: the tab runs to 48px.
    expect(tabWidths(0, [30, 10], null)).toEqual([18]);
    // Exactly on a stop goes to the next one.
    expect(tabWidths(0, [48, 10], null)).toEqual([48]);
  });

  it("left, right, centre and decimal stops", () => {
    const stops = [
      { pos: 1, align: "left" as const },
      { pos: 2, align: "right" as const },
      { pos: 3, align: "center" as const },
      { pos: 4, align: "decimal" as const },
    ];
    // Text 20px, then segments of 30, 40, 50, 60 (the decimal point 36px in).
    const w = tabWidths(0, [20, 30, 40, 50, 60], stops, [20, 30, 40, 50, 36]);
    expect(w[0]).toBe(IN - 20); // left: text starts at 1in
    expect(20 + w[0] + 30 + w[1] + 40).toBe(2 * IN); // right: text ends at 2in
    expect(2 * IN + w[2] + 25).toBe(3 * IN); // centre: middle at 3in
    expect(3 * IN + 25 + w[3] + 36).toBe(4 * IN); // decimal: point at 4in
  });

  it("past the last stop, the half inches again", () => {
    expect(tabWidths(0, [100, 5, 5], [{ pos: 0.5, align: "left" }])).toEqual([44, 43]);
  });
});
