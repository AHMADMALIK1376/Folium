import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";

import { captionsIn } from "./captions";
import { baseExtensions } from "./extensions";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make(content: JSONContent[]) {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: baseExtensions({ withHistory: true }),
    content: { type: "doc", content },
  });
  editors.push(e);
  return e;
}

function caption(kind: "figure" | "table", text: string): JSONContent {
  return { type: "caption", attrs: { kind }, content: text ? [{ type: "text", text }] : [] };
}

function paragraph(text: string): JSONContent {
  return text ? { type: "paragraph", content: [{ type: "text", text }] } : { type: "paragraph" };
}

describe("captionsIn", () => {
  it("numbers figures and tables separately, in document order", () => {
    const e = make([
      caption("figure", "Pipeline overview"),
      paragraph("Some prose."),
      caption("table", "Throughput by region"),
      caption("figure", "Detailed architecture"),
    ]);

    const entries = captionsIn(e.state.doc);

    expect(entries.map((c) => [c.kind, c.number, c.text])).toEqual([
      ["figure", 1, "Pipeline overview"],
      ["table", 1, "Throughput by region"],
      ["figure", 2, "Detailed architecture"],
    ]);
  });

  it("renumbers when a caption above it is deleted", () => {
    // The issue's own scenario (#78): insert a figure before an existing one
    // and every number after it updates -- here deletion, the same rule in
    // the other direction, since nothing is stored to go stale either way.
    const e = make([
      caption("figure", "First"),
      caption("figure", "Second"),
      caption("figure", "Third"),
    ]);

    expect(captionsIn(e.state.doc).map((c) => c.number)).toEqual([1, 2, 3]);

    // Delete the first caption node entirely.
    const firstSize = e.state.doc.child(0).nodeSize;
    e.view.dispatch(e.state.tr.delete(0, firstSize));

    expect(captionsIn(e.state.doc).map((c) => [c.number, c.text])).toEqual([
      [1, "Second"],
      [2, "Third"],
    ]);
  });

  it("renumbers when a caption is inserted above existing ones", () => {
    const e = make([caption("figure", "Existing one"), caption("figure", "Existing two")]);

    e.view.dispatch(e.state.tr.insert(0, e.schema.nodeFromJSON(caption("figure", "Inserted first"))));

    expect(captionsIn(e.state.doc).map((c) => [c.number, c.text])).toEqual([
      [1, "Inserted first"],
      [2, "Existing one"],
      [3, "Existing two"],
    ]);
  });

  it("gives an empty caption a number too", () => {
    const e = make([caption("table", "")]);

    expect(captionsIn(e.state.doc)).toEqual([{ kind: "table", number: 1, text: "", pos: 0 }]);
  });

  it("finds nothing in a document with no captions", () => {
    const e = make([paragraph("Nothing to see here.")]);

    expect(captionsIn(e.state.doc)).toEqual([]);
  });
});

describe("insertCaption", () => {
  it("inserts an editable caption of the requested kind at the cursor", () => {
    const e = make([paragraph("")]);
    e.commands.setTextSelection(1);

    e.commands.insertCaption("table");

    const entries = captionsIn(e.state.doc);
    expect(entries).toHaveLength(1);
    expect(entries[0].kind).toBe("table");
  });
});
