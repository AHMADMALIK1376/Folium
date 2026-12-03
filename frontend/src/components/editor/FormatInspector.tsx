"use client";

import type { Editor } from "@tiptap/react";

import { Button } from "@/components/ui/button";
import { inspect, resetAll, resetOverride, updateStyleToMatch, type OverrideKind } from "@/lib/editor/inspector";
import { describeStyle, DEFAULT_STYLES, type Styles } from "@/lib/editor/styles";

/**
 * E3: what the selection's style sets, what it has on top, and the way back
 * from each — Reset, one at a time or all at once — or forward: Update the
 * style to match. Always about the current selection, which it names first.
 */
export function FormatInspector({
  editor,
  styles,
  editable,
  usage,
  onModifyStyle,
  onUpdated,
}: {
  editor: Editor;
  styles: Styles;
  editable: boolean;
  usage: Record<string, number>;
  onModifyStyle: (id: string) => void;
  /** Told what Update style to match took, for a toast. */
  onUpdated: (styleName: string, taken: OverrideKind[]) => void;
}) {
  const i = inspect(editor.state, styles);
  const style = i.styleId === "mixed" ? null : styles[i.styleId];
  const name = style?.name ?? DEFAULT_STYLES[i.styleId]?.name ?? "Normal";
  const sets = describeStyle(i.style);
  const basedOn = style?.based_on ? styles[style.based_on]?.name : null;
  const users = i.styleId === "mixed" ? 0 : (usage[i.styleId] ?? 0);
  const canMatch = i.styleId !== "mixed" && i.overrides.some((o) => o.uniform !== undefined && o.kind !== "alignment" && o.kind !== "strike" && o.kind !== "highlight");

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="format-inspector">
      <p className="px-4 pb-3 text-small text-ink-600" aria-live="polite">
        Selected: <span className="text-ink-900">{i.summary}</span> · {i.paragraphs} paragraph{i.paragraphs === 1 ? "" : "s"}
      </p>

      <section aria-label="Style" className="grid gap-2.5 border-t border-line px-4 py-3.5">
        <h3 className="text-micro font-bold tracking-wide text-ink-600">STYLE</h3>
        <div className="flex items-center gap-2">
          {i.styleId === "mixed" ? (
            <>
              <span className="rounded-pill bg-neutral-100 px-2.5 py-0.5 text-small font-bold text-ink-900">Several styles</span>
              <span className="truncate text-micro text-ink-600">
                {i.styleIds.map((id) => styles[id]?.name ?? id).join(", ")}
              </span>
            </>
          ) : (
            <>
              <span className="rounded-pill bg-carmine-100 px-2.5 py-0.5 text-small font-bold text-carmine-700">{name}</span>
              {basedOn && <span className="text-micro text-ink-600">based on {basedOn}</span>}
              {editable && (
                <button
                  type="button"
                  onClick={() => onModifyStyle(i.styleId)}
                  className="ml-auto text-small font-semibold text-carmine-500 hover:underline focus-visible:outline-2 focus-visible:outline-carmine-500"
                >
                  Modify…
                </button>
              )}
            </>
          )}
        </div>
        {i.styleId !== "mixed" && (
          <p className="text-micro text-ink-600">{sets ? `Sets ${sets}` : "Sets nothing of its own: the page's defaults."}</p>
        )}
      </section>

      <section aria-label="On top of the style" className="grid gap-2.5 border-t border-line px-4 py-3.5">
        <h3 className="flex justify-between text-micro font-bold tracking-wide text-ink-600">
          ON TOP OF THE STYLE
          {i.overrides.length > 0 && <span className="text-carmine-700">{i.overrides.length}</span>}
        </h3>
        {i.overrides.length === 0 ? (
          <p className="rounded-md border border-dashed border-line p-3 text-center text-small text-ink-600">
            Nothing. This text looks exactly as {i.styleId === "mixed" ? "its styles say" : `${name} says`}.
          </p>
        ) : (
          <ul className="grid gap-1.5">
            {i.overrides.map((o) => (
              <li key={o.kind} className="flex items-center gap-2.5 rounded-md border border-line bg-paper px-2.5 py-2">
                <span className="grid min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-small font-semibold text-ink-900">
                    {`${o.label} · `}
                    {o.swatch && (
                      <span aria-hidden className="inline-block size-3 rounded-sm border border-line" style={{ background: o.swatch }} />
                    )}
                    <span className="truncate">{o.value}</span>
                  </span>
                  <span className="text-micro text-ink-600">Style says {o.styleSays}</span>
                </span>
                {editable && (
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Reset ${o.label.toLowerCase()}`}
                    onClick={() => resetOverride(editor, styles, o.kind)}
                  >
                    Reset
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && i.overrides.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => resetAll(editor, styles)}>
              Reset all
            </Button>
            {canMatch && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const taken = updateStyleToMatch(editor, styles);
                  if (taken.length) onUpdated(name, taken);
                }}
              >
                Update {name} to match
              </Button>
            )}
          </div>
        )}
        {editable && canMatch && (
          <p className="text-micro text-ink-600">
            Update changes the style, so all {users} {name} paragraph{users === 1 ? "" : "s"} take these too.
            {i.overrides.some((o) => o.kind === "alignment") && " Alignment stays on this text: a style does not set it."}
          </p>
        )}
      </section>
    </div>
  );
}
