import { readFileSync } from "node:fs";
import { join } from "node:path";

import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { baseExtensions } from "@/lib/editor/extensions";

/** Half of the contract that stops Phase 6-i's bug returning.
 *
 * `StarterKit` enabled blockquote, code blocks, inline code, strikethrough,
 * rules and hard breaks from Phase 1. They were absent from the toolbar, so they
 * looked like features Folium did not have — but they were reachable by
 * shortcut, by input rule and by paste, and the Markdown converter dropped every
 * one of them in silence. A document whose body was a quote exported as an empty
 * file.
 *
 * Nothing in either codebase asserted that the editor's schema and the converter
 * agreed. This test names what the editor allows; `backend/tests/test_editor_parity.py`
 * asserts the converter has a decision for each name. Enable a new extension and
 * this test fails until editor-schema.json is updated; update that file and the
 * backend test fails until the converter is taught what to do.
 */

const CONTRACT = JSON.parse(
  readFileSync(join(process.cwd(), "..", "editor-schema.json"), "utf-8"),
) as { nodes: string[]; marks: string[] };

/** The extensions DocumentEditor actually builds with — the same array, not a
 *  copy of it.
 *
 * This used to hold its own hardcoded list, which could drift from what the
 * editor really used and leave the contract policing something nobody rendered.
 * `baseExtensions` is now the single source both read.
 *
 * Collaboration and CollaborationCaret are deliberately outside it: they add no
 * nodes or marks of their own, only behaviour, so they cannot affect what a
 * document can contain.
 */
/** The schema TipTap itself builds from that array.
 *
 * This used to walk the extensions by hand, replacing any extension that
 * bundles others with its members. In TipTap 3 `TaskItem` bundles a helper of
 * its own, so the walk replaced the node with the helper and reported
 * `taskItem` missing from an editor that plainly had it. `getSchema` is what
 * the editor runs, and needs no editor instance to run. */
function schemaNames() {
  const schema = getSchema(baseExtensions({ withHistory: true }));
  return {
    nodes: Object.keys(schema.nodes).sort(),
    marks: Object.keys(schema.marks).sort(),
  };
}

describe("the editor's schema contract", () => {
  it("matches the node list the converters are held to", () => {
    expect(schemaNames().nodes).toEqual([...CONTRACT.nodes].sort());
  });

  it("matches the mark list the converters are held to", () => {
    expect(schemaNames().marks).toEqual([...CONTRACT.marks].sort());
  });

  it("still allows the types that were silently dropped before Phase 6-i", () => {
    // Named individually so that removing one from StarterKit is a deliberate
    // act rather than something noticed later by a user losing a code sample.
    const { nodes, marks } = schemaNames();

    expect(nodes).toEqual(expect.arrayContaining(["blockquote", "codeBlock", "horizontalRule", "hardBreak"]));
    expect(marks).toEqual(expect.arrayContaining(["code", "strike"]));
  });
});
