import { Editor } from "@tiptap/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { baseExtensions } from "@/lib/editor/extensions";
import { formatOf } from "@/lib/editor/paragraphFormat";

import { ParagraphDialog } from "./ParagraphControls";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make() {
  const e = new Editor({
    element: document.createElement("div"),
    extensions: baseExtensions({ withHistory: true }),
    content: {
      type: "doc",
      content: [
        { type: "paragraph", attrs: { indentLeft: 0.5 }, content: [{ type: "text", text: "one" }] },
        { type: "paragraph", attrs: { indentLeft: 1, lineHeight: 2 }, content: [{ type: "text", text: "two" }] },
      ],
    },
  });
  editors.push(e);
  e.commands.selectAll();
  return e;
}

describe("ParagraphDialog", () => {
  it("changes only what was edited: different indents are kept", () => {
    const e = make();
    render(<ParagraphDialog editor={e as never} open onOpenChange={() => {}} />);
    // Mixed indents read as blank, and stay as they were.
    expect((screen.getByLabelText("Left") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("After"), { target: { value: "6" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const [a, b] = [e.state.doc.child(0), e.state.doc.child(1)].map(formatOf);
    expect([a.indentLeft, b.indentLeft]).toEqual([0.5, 1]);
    expect([a.spaceAfter, b.spaceAfter]).toEqual([6, 6]);
    expect(b.lineHeight).toBe(2);
  });

  it("adds a tab stop and sets a hanging indent, in one undo step", () => {
    const e = make();
    render(<ParagraphDialog editor={e as never} open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByLabelText("Left"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Special"), { target: { value: "hanging" } });
    fireEvent.change(screen.getByLabelText("By"), { target: { value: "0.5" } });
    fireEvent.change(screen.getByLabelText("Position"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Alignment"), { target: { value: "right" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(screen.getByRole("list", { name: "Tab stops" }).textContent).toContain("3 in");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    const a = formatOf(e.state.doc.child(0));
    expect(a).toMatchObject({ indentLeft: 1.5, indentFirst: -0.5, tabStops: [{ pos: 3, align: "right" }] });
    e.commands.undo();
    expect(formatOf(e.state.doc.child(0)).indentLeft).toBe(0.5);
  });
});
