import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";
import { columns, describeSection, geometryOfSection, sectionsOf, type SectionSetup } from "./sections";
import { SectionLayout, sectionAtCaret, sectionsIn } from "./sectionLayout";

const PORTRAIT: SectionSetup = { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } };
const LANDSCAPE: SectionSetup = { size: "a4", orientation: "landscape", margins: { top: 1, right: 0.5, bottom: 1, left: 0.5 } };

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

const p = (text: string): JSONContent => ({ type: "paragraph", content: text ? [{ type: "text", text }] : [] });
const brk = (setup: SectionSetup): JSONContent => ({ type: "sectionBreak", attrs: setup });

function make(content: JSONContent[], base = PORTRAIT) {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), SectionLayout.configure({ base })],
    content: { type: "doc", content },
  });
  return editor;
}

describe("sections", () => {
  it("makes a document without breaks one section, with the document's setup", () => {
    // Documents from before sections existed need no migration: they are this.
    const e = make([p("one"), p("two")]);
    expect(sectionsIn(e.state)).toEqual([{ setup: PORTRAIT, from: 0 }]);
  });

  it("starts a section at every break, with the break's own setup", () => {
    const e = make([p("report"), brk(LANDSCAPE), p("wide table"), brk(PORTRAIT), p("back")]);
    const sections = sectionsOf(e.state.doc, PORTRAIT);
    expect(sections.map((s) => s.setup.orientation)).toEqual(["portrait", "landscape", "portrait"]);
  });

  it("knows which section the caret is in", () => {
    const e = make([p("report"), brk(LANDSCAPE), p("wide table")]);
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    expect(sectionAtCaret(e.state)?.index).toBe(1);
    e.commands.setTextSelection(2);
    expect(sectionAtCaret(e.state)?.index).toBe(0);
  });
});

describe("insertSectionBreak", () => {
  it("starts the new section as a copy of the one it splits", () => {
    const e = make([p("before after")], LANDSCAPE);
    e.commands.setTextSelection(7);
    e.commands.insertSectionBreak();

    const types = (e.getJSON().content ?? []).map((n) => n.type);
    expect(types).toEqual(["paragraph", "sectionBreak", "paragraph"]);
    expect(sectionsIn(e.state)[1].setup).toEqual(LANDSCAPE);
  });
});

describe("setSectionSetup", () => {
  it("changes that section and no other", () => {
    // The rule: section settings never leak to other sections.
    const e = make([p("a"), brk(PORTRAIT), p("b"), brk(PORTRAIT), p("c")]);
    e.commands.setSectionSetup(1, LANDSCAPE);

    const sections = sectionsIn(e.state);
    expect(sections[0].setup).toEqual(PORTRAIT);
    expect(sections[1].setup).toEqual(LANDSCAPE);
    expect(sections[2].setup).toEqual(PORTRAIT);
  });

  it("does not touch the first section, which is the document's page setup", () => {
    const e = make([p("a"), brk(PORTRAIT), p("b")]);
    expect(e.commands.setSectionSetup(0, LANDSCAPE)).toBe(false);
  });

  it("gives each break its own copy of the margins", () => {
    const e = make([p("a")]);
    e.commands.setTextSelection(2);
    e.commands.insertSectionBreak(PORTRAIT);
    e.commands.setSectionSetup(1, { ...PORTRAIT, margins: { ...PORTRAIT.margins, left: 2 } });
    expect(PORTRAIT.margins.left).toBe(1);
  });
});

describe("the layout across the sheet", () => {
  it("centres each section's page on a sheet as wide as the widest", () => {
    const layout = columns([geometryOfSection(PORTRAIT), geometryOfSection(LANDSCAPE)]);
    // A4 landscape is 11.69in wide; portrait 8.27in.
    expect(layout.width).toBeCloseTo(11.69 * 96);
    const portrait = layout.columns[0];
    expect(portrait.pageLeft).toBeCloseTo(((11.69 - 8.27) / 2) * 96);
    expect(portrait.left).toBeCloseTo(portrait.pageLeft + 96);
    expect(layout.columns[1].left).toBeCloseTo(48);
  });

  it("places blocks in their section's column, and only when there are sections", () => {
    const single = make([p("a")]);
    expect(single.view.dom.querySelector(".folium-section-block")).toBeNull();
    single.destroy();
    editor = null;

    const e = make([p("a"), brk(LANDSCAPE), p("b")]);
    const blocks = e.view.dom.querySelectorAll<HTMLElement>(".folium-section-block");
    expect([...blocks].map((b) => b.dataset.section)).toEqual(["0", "0", "1"]);
    expect(blocks[2].style.getPropertyValue("page")).toBe("folium-s1");
  });

  it("names a setup", () => {
    expect(describeSection(LANDSCAPE)).toBe("A4 · Landscape");
  });
});
