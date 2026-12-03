import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { DocumentStyles, stylesIn } from "./documentStyles";
import { baseExtensions } from "./extensions";
import { inspect, resetAll, resetOverride, styleMatching, updateStyleToMatch } from "./inspector";
import { DEFAULT_STYLES } from "./styles";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make(content: JSONContent[]) {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), DocumentStyles.configure({ initial: DEFAULT_STYLES })],
    content: { type: "doc", content },
  });
  editors.push(e);
  return e;
}

/** "2.1 Phase one", a Heading 2 in carmine at 18pt, centred: three overrides. */
const threeOverrides: JSONContent = {
  type: "heading",
  attrs: { level: 2, textAlign: "center" },
  content: [{ type: "text", text: "Phase one", marks: [{ type: "textStyle", attrs: { color: "#d41f26", fontSize: "18pt" } }] }],
};

const kinds = (e: Editor) => inspect(e.state, stylesIn(e.state)).overrides.map((o) => o.kind);

describe("inspect", () => {
  it("explains the caret's paragraph when nothing is selected", () => {
    const e = make([threeOverrides]);
    e.commands.setTextSelection(3);
    const i = inspect(e.state, stylesIn(e.state));

    expect(i.summary).toBe("“Phase one”");
    expect(i.paragraphs).toBe(1);
    expect(i.styleId).toBe("heading2");
    expect(i.overrides.map((o) => [o.label, o.value, o.styleSays])).toEqual([
      ["Colour", "Carmine", "Ink"],
      ["Size", "18pt", "the default size"],
      ["Alignment", "Centre", "Left"],
    ]);
  });

  it("says when nothing is on top of the style", () => {
    const e = make([{ type: "paragraph", content: [{ type: "text", text: "Plain" }] }]);
    e.commands.setTextSelection(2);
    expect(kinds(e)).toEqual([]);
  });

  it("says when the selection is mixed, in style and in values", () => {
    const e = make([
      { type: "paragraph", content: [{ type: "text", text: "Small", marks: [{ type: "textStyle", attrs: { fontSize: "12pt" } }] }] },
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Large", marks: [{ type: "textStyle", attrs: { fontSize: "18pt" } }, { type: "bold" }] }] },
      { type: "paragraph", content: [{ type: "text", text: "Bold", marks: [{ type: "bold" }] }] },
    ]);
    e.commands.selectAll();
    const i = inspect(e.state, stylesIn(e.state));

    expect(i.styleId).toBe("mixed");
    expect(i.paragraphs).toBe(3);
    const size = i.overrides.find((o) => o.kind === "fontSize")!;
    // Part of it has no size of its own, and that is said too.
    expect(size.value).toBe("Mixed: the default size, 12pt, 18pt");
    expect(size.uniform).toBeUndefined();
    expect(i.overrides.find((o) => o.kind === "bold")?.value).toBe("On in part");
  });

  it("does not count bold on a heading, which is bold already", () => {
    const e = make([{ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title", marks: [{ type: "bold" }] }] }]);
    e.commands.setTextSelection(2);
    expect(kinds(e)).toEqual([]);
  });

  it("follows the selection as it moves", () => {
    // The rule: the inspector always explains the current selection.
    const e = make([threeOverrides, { type: "paragraph", content: [{ type: "text", text: "Body" }] }]);
    e.commands.setTextSelection(3);
    expect(inspect(e.state, stylesIn(e.state)).styleId).toBe("heading2");
    e.commands.setTextSelection(e.state.doc.content.size - 2);
    const i = inspect(e.state, stylesIn(e.state));
    expect(i.styleId).toBe("normal");
    expect(i.summary).toBe("“Body”");
    expect(i.overrides).toEqual([]);
  });
});

describe("reset", () => {
  it("takes three overrides off one at a time, each an undo step", () => {
    // The issue's scenario.
    const e = make([threeOverrides]);
    e.commands.setTextSelection(3);

    resetOverride(e, stylesIn(e.state), "color");
    expect(kinds(e)).toEqual(["fontSize", "alignment"]);
    resetOverride(e, stylesIn(e.state), "alignment");
    expect(kinds(e)).toEqual(["fontSize"]);
    resetOverride(e, stylesIn(e.state), "fontSize");
    expect(kinds(e)).toEqual([]);

    // The words are untouched, and the caret is where it was.
    expect(e.getText()).toBe("Phase one");
    expect(e.state.selection.from).toBe(3);

    e.commands.undo();
    expect(kinds(e)).toEqual(["fontSize"]);
  });

  it("takes everything off at once with Reset all", () => {
    const e = make([threeOverrides]);
    e.commands.setTextSelection(3);
    resetAll(e, stylesIn(e.state));
    expect(kinds(e)).toEqual([]);
    e.commands.undo();
    expect(kinds(e)).toEqual(["color", "fontSize", "alignment"]);
  });
});

describe("update style to match", () => {
  it("moves the shared formatting into the style, so every paragraph using it changes", () => {
    const e = make([threeOverrides, { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Phase two" }] }]);
    e.commands.setTextSelection(3);

    const taken = updateStyleToMatch(e, stylesIn(e.state));

    expect(taken).toEqual(["color", "fontSize"]);
    expect(stylesIn(e.state).heading2).toMatchObject({ color: "#d41f26", font_size: 18 });
    // This heading no longer needs them on top; alignment, which a style here
    // cannot hold, stays.
    expect(kinds(e)).toEqual(["alignment"]);

    // One undo step for the lot.
    e.commands.undo();
    expect(stylesIn(e.state).heading2).toEqual(DEFAULT_STYLES.heading2);
    expect(kinds(e)).toEqual(["color", "fontSize", "alignment"]);
  });

  it("takes only what the whole selection shares", () => {
    const { taken } = styleMatching({ name: "x" }, [
      { kind: "fontSize", label: "Size", value: "Mixed", styleSays: "", uniform: undefined },
      { kind: "italic", label: "Italic", value: "On", styleSays: "Off", uniform: true },
    ]);
    expect(taken).toEqual(["italic"]);
  });
});

describe("paragraph layout as overrides (#61)", () => {
  it("lists indents, spacing, line spacing and tab stops, each with its own reset", () => {
    const e = make([
      {
        type: "paragraph",
        attrs: { indentLeft: 0.5, indentFirst: -0.25, spaceAfter: 6, lineHeight: 1.5, tabStops: [{ pos: 2, align: "left" }] },
        content: [{ type: "text", text: "Fees" }],
      },
    ]);
    e.commands.setTextSelection(2);
    const i = inspect(e.state, stylesIn(e.state));
    expect(i.overrides.map((o) => [o.label, o.value])).toEqual([
      ["Indents", "Left 0.5 in · Hanging 0.25 in"],
      ["Spacing", "After 6pt"],
      ["Line spacing", "1.5"],
      ["Tab stops", "1 stop"],
    ]);
    resetOverride(e, stylesIn(e.state), "spacing");
    expect(kinds(e)).toEqual(["indent", "lineSpacing", "tabStops"]);
    resetAll(e, stylesIn(e.state));
    expect(kinds(e)).toEqual([]);
    // Undo brings them back. (Both resets fall in one undo group here, typed
    // within half a second of each other, so all four return.)
    e.commands.undo();
    expect(kinds(e)).toEqual(expect.arrayContaining(["indent", "lineSpacing", "tabStops"]));
  });
});
