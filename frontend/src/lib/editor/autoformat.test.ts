import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AUTOFORMAT_RULES, Autoformat, undoFired, type Fired } from "./autoformat";
import { baseExtensions } from "./extensions";

const editors: Editor[] = [];
afterEach(() => editors.splice(0).forEach((e) => e.destroy()));

function make(off: string[] = []) {
  const fired: Fired[] = [];
  const offSet = new Set(off);
  const e = new Editor({
    element: document.createElement("div"),
    extensions: [
      ...baseExtensions({ withHistory: true }),
      Autoformat.configure({ isOn: (id) => !offSet.has(id), onFired: (f) => fired.push(f) }),
    ],
    content: { type: "doc", content: [{ type: "paragraph" }] },
  });
  editors.push(e);
  return { e, fired, off: offSet };
}

/** Types as a person does: one character at a time, through the same hook
 *  the browser's text input reaches, so input rules run as they do live. */
function type(e: Editor, text: string) {
  for (const ch of text) {
    const { from, to } = e.state.selection;
    const handled = e.view.someProp("handleTextInput", (f) => f(e.view, from, to, ch, () => e.state.tr.insertText(ch, from, to)));
    if (!handled) e.view.dispatch(e.state.tr.insertText(ch, from, to));
  }
}

const blocks = (e: Editor) => (e.getJSON().content ?? []).map((n) => n.type);
const text = (e: Editor) => e.state.doc.textBetween(0, e.state.doc.content.size, "\n");

describe("autoformat registry", () => {
  it("names every rule once, in plain words", () => {
    const ids = AUTOFORMAT_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(13);
    for (const r of AUTOFORMAT_RULES) expect(r.changed).toMatch(/^[A-Z]/);
  });

  it.each([
    ["- ", "bulletList", "bulletList"],
    ["1. ", "orderedList", "orderedList"],
    ["[ ] ", "taskItem", "taskList"],
    ["## ", "heading", "heading"],
    ["> ", "blockquote", "blockquote"],
    ["``` ", "codeBlock", "codeBlock"],
  ])("“%s” fires %s, and says which rule it was", (typed, id, block) => {
    const { e, fired } = make();
    type(e, typed);
    expect(blocks(e)[0]).toBe(block);
    expect(fired.map((f) => f.rule.id)).toEqual([id]);
  });

  it("reports mark rules too", () => {
    const { e, fired } = make();
    type(e, "a **bold** ");
    expect(e.getJSON().content?.[0].content?.some((n) => n.marks?.some((m) => m.type === "bold"))).toBe(true);
    expect(fired.map((f) => f.rule.id)).toEqual(["bold"]);
  });

  it("keeps TipTap's own behaviour: “4. ” starts a list at 4", () => {
    const { e } = make();
    type(e, "4. ");
    expect(e.getJSON().content?.[0].attrs?.start).toBe(4);
  });

  it("does nothing when a rule is off: what was typed stays typed", () => {
    const { e, fired } = make(["orderedList"]);
    type(e, "1. Import");
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("1. Import");
    expect(fired).toEqual([]);
    // Others still fire.
    e.commands.setContent({ type: "doc", content: [{ type: "paragraph" }] });
    type(e, "- ");
    expect(blocks(e)).toEqual(["bulletList"]);
  });
});

describe("undoing an autoformat in one click", () => {
  it("puts back exactly what was typed", () => {
    const { e, fired } = make();
    type(e, "1. ");
    expect(blocks(e)).toEqual(["orderedList"]);
    expect(undoFired(e, fired[0])).toBe(true);
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("1. ");
  });

  it("still works after more typing, keeping that typing", () => {
    const { e, fired } = make();
    type(e, "1. Import contracts");
    expect(undoFired(e, fired[0])).toBe(true);
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("1. Import contracts");
  });

  it("undoes a mark rule after more typing", () => {
    const { e, fired } = make();
    type(e, "a **b** and more");
    expect(undoFired(e, fired[0])).toBe(true);
    expect(text(e)).toBe("a **b** and more");
    expect(JSON.stringify(e.getJSON())).not.toContain('"bold"');
  });

  it("is one undo: only once, and a second click does nothing", () => {
    const { e, fired } = make();
    type(e, "## Plan");
    expect(undoFired(e, fired[0])).toBe(true);
    expect(undoFired(e, fired[0])).toBe(false);
    expect(text(e)).toBe("## Plan");
  });

  it("Backspace straight after still undoes it, as it always has", () => {
    const { e } = make();
    type(e, "> ");
    expect(blocks(e)).toEqual(["blockquote"]);
    e.commands.undoInputRule();
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("> ");
  });

  it("scenario: type “1. ” → list → Undo from the toast → Turn off", () => {
    const { e, fired, off } = make();
    const toast = vi.fn();
    type(e, "1. ");
    expect(blocks(e)).toEqual(["orderedList"]);
    toast(fired[0].rule.changed);
    expect(toast).toHaveBeenCalledWith("Changed to a numbered list");

    // Undo
    undoFired(e, fired[0]);
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("1. ");

    // Turn off: typing it again leaves it as typed.
    off.add("orderedList");
    e.commands.setContent({ type: "doc", content: [{ type: "paragraph" }] });
    type(e, "1. Second");
    expect(blocks(e)).toEqual(["paragraph"]);
    expect(text(e)).toBe("1. Second");
    expect(fired).toHaveLength(1);
  });
});
