"use client";

import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { useEffect, useState } from "react";

import { captionsIn, type CaptionEntry, type CaptionKind } from "@/lib/editor/captions";

const TITLE: Record<CaptionKind, string> = {
  figure: "List of figures",
  table: "List of tables",
};

const EMPTY: Record<CaptionKind, string> = {
  figure: "Figures will appear here as you caption them.",
  table: "Tables will appear here as you caption them.",
};

/** Mirrors TableOfContentsView: read the document on every change, draw the
 *  captions of one kind, nothing stored. See captions.ts for why.
 */
export function ListOfCaptionsView({ editor, node }: NodeViewProps) {
  const kind: CaptionKind = node.attrs.kind === "table" ? "table" : "figure";
  const [entries, setEntries] = useState<CaptionEntry[]>(() =>
    captionsIn(editor.state.doc).filter((entry) => entry.kind === kind),
  );

  useEffect(() => {
    const refresh = () =>
      setEntries(captionsIn(editor.state.doc).filter((entry) => entry.kind === kind));

    const onTransaction = ({ transaction }: { transaction: Transaction }) => {
      if (transaction.docChanged) refresh();
    };

    refresh();
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [editor, kind]);

  const jumpTo = (entry: CaptionEntry) => {
    const tr = editor.state.tr;
    tr.setSelection(TextSelection.create(tr.doc, Math.min(entry.pos + 1, tr.doc.content.size)));
    editor.view.dispatch(tr.scrollIntoView());
    editor.commands.focus();
  };

  return (
    <NodeViewWrapper
      className="folium-list-of-captions my-4 rounded-md border border-neutral-200 px-4 py-3"
      aria-label={TITLE[kind]}
    >
      <p className="mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
        {TITLE[kind]}
      </p>

      {entries.length === 0 ? (
        <p className="text-sm text-neutral-400">{EMPTY[kind]}</p>
      ) : (
        <ol className="grid gap-0.5">
          {entries.map((entry) => (
            <li key={`${entry.pos}-${entry.number}`}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => jumpTo(entry)}
                className="w-full text-left text-sm text-neutral-700 hover:text-carmine-600 hover:underline"
              >
                <span className="mr-1.5 tabular-nums text-neutral-500">
                  {kind === "figure" ? "Figure" : "Table"} {entry.number}
                </span>
                {entry.text}
              </button>
            </li>
          ))}
        </ol>
      )}
    </NodeViewWrapper>
  );
}
