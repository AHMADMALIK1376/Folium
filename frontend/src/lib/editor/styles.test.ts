import { Editor, getSchema, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";

import { DocumentStyles, stylesIn } from "./documentStyles";
import { baseExtensions } from "./extensions";
import {
  DEFAULT_STYLES,
  describeStyle,
  headingNumbers,
  hasOwnFormatting,
  newStyleId,
  resolveStyle,
  styleAtSelection,
  stylesCss,
  styleUsage,
  type Styles,
  withDefaultStyles,
} from "./styles";
import { outlineOf } from "./document";
import { syncStyles } from "./stylesSync";

const editors: Editor[] = [];
afterEach(() => {
  editors.splice(0).forEach((e) => e.destroy());
});

const p = (text: string, styleId?: string): JSONContent => ({
  type: "paragraph",
  attrs: styleId ? { styleId } : {},
  content: [{ type: "text", text }],
});
const h = (level: number, text: string): JSONContent => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });

function make(content: JSONContent[], styles: Styles = DEFAULT_STYLES) {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), DocumentStyles.configure({ initial: styles })],
    content: { type: "doc", content },
  });
  editors.push(e);
  return e;
}

describe("stylesCss", () => {
  it("draws every paragraph of a style from that style", () => {
    // The rule: changing a style updates every paragraph using it. They refer
    // to it rather than copying it, so one rule reaches them all.
    const css = stylesCss({ ...DEFAULT_STYLES, heading2: { name: "Heading 2", font_family: "Georgia, serif", font_size: 16 } });
    expect(css).toContain(".folium-prose h2:not([data-style]) { font-family: Georgia, serif; font-size: 16pt; }");
  });

  it("sets nothing for a style that sets nothing, so documents look as they did", () => {
    const css = stylesCss(DEFAULT_STYLES);
    expect(css).not.toContain("h2:not");
    expect(css).not.toContain("p:not");
  });

  it("follows the style a style is based on", () => {
    const styles: Styles = {
      normal: { name: "Normal", font_family: "Georgia, serif" },
      note: { name: "Note", based_on: "normal", font_size: 9 },
    };
    expect(resolveStyle(styles, "note")).toMatchObject({ font_family: "Georgia, serif", font_size: 9 });
    expect(stylesCss(styles)).toContain('[data-style="note"] { font-family: Georgia, serif; font-size: 9pt; }');
  });

  it("does not loop on a style based on itself", () => {
    expect(resolveStyle({ a: { name: "A", based_on: "a" } }, "a")).toMatchObject({ name: "A" });
  });

  it("keeps an id it cannot trust out of the selector", () => {
    expect(stylesCss({ 'x"] body {': { name: "x", font_size: 9 } })).toBe("");
  });

  it("asks print to keep a heading with what follows, and to break before", () => {
    const css = stylesCss({ h: { name: "H", keep_with_next: true, page_break_before: true } });
    expect(css).toContain("@media print");
    expect(css).toContain("break-after: avoid");
    expect(css).toContain("break-before: page");
  });
});

describe("applyStyle", () => {
  it("makes the built-in headings heading nodes, and others an attribute", () => {
    const e = make([p("A line")]);
    e.commands.setTextSelection(2);

    e.commands.applyStyle("heading2");
    expect(e.getJSON().content?.[0]).toMatchObject({ type: "heading", attrs: { level: 2, styleId: null } });

    e.commands.applyStyle("title");
    expect(e.getJSON().content?.[0]).toMatchObject({ type: "paragraph", attrs: { styleId: "title" } });
    expect(e.getHTML()).toContain('data-style="title"');

    e.commands.applyStyle("normal");
    expect(e.getJSON().content?.[0]).toMatchObject({ type: "paragraph", attrs: { styleId: null } });
  });
});

describe("the style at the selection", () => {
  it("names one style, or says there are several", () => {
    const e = make([h(2, "One"), p("Two"), p("Three", "caption")]);
    e.commands.setTextSelection(2);
    expect(styleAtSelection(e.state)).toBe("heading2");
    e.commands.setTextSelection({ from: 2, to: e.state.doc.content.size - 1 });
    expect(styleAtSelection(e.state)).toBe("mixed");
  });

  it("knows when a paragraph has formatting of its own", () => {
    const e = make([p("Plain")]);
    e.commands.setTextSelection(2);
    expect(hasOwnFormatting(e.state)).toBe(false);
    e.commands.setTextAlign("center");
    expect(hasOwnFormatting(e.state)).toBe(true);
  });

  it("counts the paragraphs using each style", () => {
    const e = make([h(2, "A"), h(2, "B"), p("C"), p("D", "caption")]);
    expect(styleUsage(e.state.doc)).toEqual({ heading2: 2, normal: 1, caption: 1 });
  });
});

describe("changing a style", () => {
  it("is one undo step", () => {
    const e = make([h(2, "Heading")]);
    e.commands.setStyles({ ...DEFAULT_STYLES, heading2: { name: "Heading 2", font_size: 20 } });
    expect(stylesIn(e.state).heading2.font_size).toBe(20);
    e.commands.undo();
    expect(stylesIn(e.state).heading2).toEqual(DEFAULT_STYLES.heading2);
  });

  it("leaves every paragraph as it was: they follow by reference", () => {
    const e = make([h(2, "A"), h(2, "B")]);
    const before = JSON.stringify(e.getJSON());
    e.commands.setStyles({ ...DEFAULT_STYLES, heading2: { name: "Heading 2", font_size: 20 } });
    expect(JSON.stringify(e.getJSON())).toBe(before);
  });
});

describe("syncStyles", () => {
  it("carries a change to a collaborator, who does not save it", () => {
    // Two people, two Y.Docs, joined the way a room joins them.
    const [a, b] = [new Y.Doc(), new Y.Doc()];
    a.on("update", (u: Uint8Array) => Y.applyUpdate(b, u));
    b.on("update", (u: Uint8Array) => Y.applyUpdate(a, u));
    const ea = make([h(2, "Mine")]);
    const eb = make([h(2, "Theirs")]);
    const told: unknown[] = [];
    syncStyles(ea, a, "Ahmad");
    syncStyles(eb, b, "Daniel", (change) => told.push(change));

    ea.commands.setStyles({ ...stylesIn(ea.state), heading2: { name: "Heading 2", font_size: 22 } });

    expect(stylesIn(eb.state).heading2.font_size).toBe(22);
    expect(told).toEqual([{ by: "Ahmad", style: "Heading 2" }]);
  });
});

describe("helpers", () => {
  it("makes a unique id from a name", () => {
    expect(newStyleId(DEFAULT_STYLES, "Pull quote")).toBe("pull-quote");
    expect(newStyleId({ ...DEFAULT_STYLES, "pull-quote": { name: "x" } }, "Pull quote")).toBe("pull-quote-2");
    expect(newStyleId(DEFAULT_STYLES, "Title")).toBe("title-2");
  });

  it("describes what a style sets", () => {
    expect(describeStyle({ name: "x", font_size: 14, font_family: "'Inter', sans-serif", font_weight: 600 })).toBe(
      "14pt · Inter · Semibold",
    );
  });
});

describe("heading numbering (#60)", () => {
  const schemaDoc = (blocks: [number | null, string, string?][]) =>
    getSchema(baseExtensions({ withHistory: false })).nodeFromJSON({
      type: "doc",
      content: blocks.map(([level, text, styleId]) =>
        level
          ? { type: "heading", attrs: { level, styleId: styleId ?? null }, content: [{ type: "text", text }] }
          : { type: "paragraph", content: [{ type: "text", text }] },
      ),
    });
  const numbered = (levels: number[]) => {
    const styles = withDefaultStyles(null);
    for (const l of levels) styles[`heading${l}`] = { ...styles[`heading${l}`], numbered: true };
    return styles;
  };
  const doc = schemaDoc([
    [1, "Intro"],
    [2, "Scope"],
    [2, "Terms"],
    [3, "Deep"],
    [null, "text"],
    [1, "Plan"],
    [3, "Skip a level"],
    [2, "Phase"],
    [2, "Styled", "pull-quote"],
  ]);

  it("numbers nothing until a heading style asks", () => {
    expect(headingNumbers(doc, withDefaultStyles(null)).size).toBe(0);
    expect(stylesCss(withDefaultStyles(null))).not.toContain("counter");
  });

  it("numbers 1 / 1.1 / 1.1.1, restarting the lower levels under each heading", () => {
    const n = [...headingNumbers(doc, numbered([1, 2, 3])).values()];
    expect(n).toEqual(["1", "1.1", "1.2", "1.2.1", "2", "2.0.1", "2.1"]);
  });

  it("counts every level but shows only the numbered ones", () => {
    const n = [...headingNumbers(doc, numbered([2])).values()];
    expect(n).toEqual(["1.1", "1.2", "2.1"]);
  });

  it("draws the same numbers with CSS counters, and leaves restyled headings alone", () => {
    const css = stylesCss(numbered([1, 2, 3]));
    expect(css).toContain("h1:not([data-style]) { counter-increment: folium-h1; counter-reset: folium-h2 folium-h3; }");
    expect(css).toContain(".folium-prose:not(.folium-style-preview)");
    expect(css).toContain('h2:not([data-style])::before { content: counter(folium-h1) "." counter(folium-h2)');
  });

  it("starts at the highest level used: top-level H2s are 1, 2, not 0.1, 0.2", () => {
    const h2doc = schemaDoc([
      [2, "Scope"],
      [3, "Import"],
      [2, "Timeline"],
    ]);
    expect([...headingNumbers(h2doc, numbered([2, 3])).values()]).toEqual(["1", "1.1", "2"]);
    const css = stylesCss(numbered([2, 3]), { topHeading: 2 });
    expect(css).not.toContain("folium-h1");
    expect(css).toContain('h3:not([data-style])::before { content: counter(folium-h2) "." counter(folium-h3)');
  });

  it("puts the numbers in the outline and the contents list", () => {
    const outline = outlineOf(doc, numbered([1, 2]));
    expect(outline.map((h) => h.number ?? "")).toEqual(["1", "1.1", "1.2", "", "2", "", "2.1", ""]);
  });
});
