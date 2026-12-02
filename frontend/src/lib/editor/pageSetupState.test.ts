import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "./extensions";
import type { PageSetup } from "./pageSetup";
import { differences, onlyPageSetup, PageSetupState, pageSetupIn } from "./pageSetupState";

const A4: PageSetup = { size: "a4", orientation: "portrait", margins: { top: 1, right: 1, bottom: 1, left: 1 } };

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function make(initial = A4) {
  editor = new Editor({
    element: document.createElement("div"),
    extensions: [...baseExtensions({ withHistory: true }), PageSetupState.configure({ initial })],
    content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }] },
  });
  return editor;
}

describe("page setup changes", () => {
  it("are one undo step each", () => {
    const e = make();
    e.commands.changePageSetup({ ...A4, size: "letter" });
    expect(pageSetupIn(e.state)?.size).toBe("letter");

    e.commands.undo();
    expect(pageSetupIn(e.state)?.size).toBe("a4");

    e.commands.redo();
    expect(pageSetupIn(e.state)?.size).toBe("letter");
  });

  it("undo in order with the typing around them", () => {
    const e = make();
    e.commands.setTextSelection(6);
    e.commands.insertContent(" world");
    e.commands.changePageSetup({ ...A4, orientation: "landscape" });
    e.commands.insertContent("!");

    e.commands.undo(); // the "!"
    expect(e.getText()).toBe("Hello world");
    expect(pageSetupIn(e.state)?.orientation).toBe("landscape");

    e.commands.undo(); // the orientation, alone
    expect(pageSetupIn(e.state)?.orientation).toBe("portrait");
    expect(e.getText()).toBe("Hello world");
  });

  it("undoes only the part it changed", () => {
    // Margins first, then the size: undoing the size leaves the margins.
    const e = make();
    e.commands.changePageSetup({ ...A4, margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } });
    e.commands.changePageSetup({ ...pageSetupIn(e.state)!, size: "legal" });
    e.commands.undo();

    expect(pageSetupIn(e.state)).toEqual({ ...A4, margins: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } });
  });

  it("can stay out of the history, for a header being typed", () => {
    const e = make();
    e.commands.changePageSetup({ ...A4, size: "letter" });
    e.commands.changePageSetup({ ...pageSetupIn(e.state)!, orientation: "landscape" }, { history: false });
    e.commands.undo();

    expect(pageSetupIn(e.state)?.size).toBe("a4");
    expect(pageSetupIn(e.state)?.orientation).toBe("landscape");
  });

  it("leaves the document as it was, and says so", () => {
    const e = make();
    let only = false;
    e.on("transaction", ({ transaction }) => (only = onlyPageSetup(transaction)));
    e.commands.changePageSetup({ ...A4, size: "letter" });

    expect(only).toBe(true);
    expect(e.getText()).toBe("Hello");
  });

  it("does nothing when nothing changed", () => {
    const e = make();
    expect(e.commands.changePageSetup({ ...A4 })).toBe(false);
  });
});

describe("differences", () => {
  it("splits headers and footers by part", () => {
    const hf = (first: boolean) =>
      ({ different_first: first, different_odd_even: false }) as unknown as PageSetup["header_footer"];
    const paths = differences({ ...A4, header_footer: hf(false) }, { ...A4, header_footer: hf(true) }).map((d) => d.path);
    expect(paths).toEqual([["header_footer", "different_first"]]);
  });
});
