"use client";

import type { Editor } from "@tiptap/react";
import { cloneElement, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatCss,
  LINE_SPACINGS,
  selectedParagraphs,
  sharedFormat,
  type ParagraphFormat,
  type TabAlign,
  type TabStop,
} from "@/lib/editor/paragraphFormat";
import { cn } from "@/lib/utils";

/** The icon for line and paragraph spacing: lines with a double arrow. */
export function SpacingIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M10 6h11M10 12h11M10 18h11" />
      <path d="M5 4v16M2.5 6.5 5 4l2.5 2.5M2.5 17.5 5 20l2.5-2.5" />
    </svg>
  );
}

export function IndentIcon({ out }: { out?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden>
      <path d="M3 5h18M11 10h10M11 14h10M3 19h18" />
      <path d={out ? "M7 9l-4 3 4 3" : "M3 9l4 3-4 3"} />
    </svg>
  );
}

const ROW =
  "flex h-[30px] w-full items-center gap-2 rounded-md px-2.5 text-left text-[13.5px] text-ink-900 hover:bg-carmine-50 focus-visible:bg-carmine-50 focus-visible:outline-none";

/**
 * Line and paragraph spacing, in the toolbar: the four line spacings Word
 * offers, a space above or below, and the Paragraph dialog for the rest. Each
 * applies to every selected paragraph, as one undo step, on top of its style.
 */
export function SpacingMenu({ editor, onOpenSettings }: { editor: Editor; onOpenSettings: () => void }) {
  const shared = sharedFormat(editor.state);
  const set = (patch: Partial<ParagraphFormat>) => editor.chain().focus().setParagraphFormat(patch).run();
  return (
    <div role="menu" aria-label="Line and paragraph spacing" className="grid w-[248px] gap-0.5">
      <p className="px-2.5 pt-1 pb-0.5 text-micro font-bold tracking-wide text-ink-600">LINE SPACING</p>
      {LINE_SPACINGS.map(([value, label]) => {
        const on = shared.lineHeight === value;
        return (
          <button
            key={label}
            type="button"
            role="menuitemradio"
            aria-checked={on}
            onClick={() => set({ lineHeight: value })}
            className={cn(ROW, on && "bg-carmine-50 font-semibold")}
          >
            <span aria-hidden className="w-3.5 text-carmine-500">
              {on ? "✓" : ""}
            </span>
            {label}
          </button>
        );
      })}
      <span aria-hidden className="my-1 h-px bg-line" />
      {shared.spaceBefore ? (
        <button type="button" role="menuitem" className={ROW} onClick={() => set({ spaceBefore: null })}>
          <span className="w-3.5" />
          Remove space before paragraph
        </button>
      ) : (
        <button type="button" role="menuitem" className={ROW} onClick={() => set({ spaceBefore: 12 })}>
          <span className="w-3.5" />
          Add space before paragraph
        </button>
      )}
      {shared.spaceAfter === 0 ? (
        <button type="button" role="menuitem" className={ROW} onClick={() => set({ spaceAfter: null })}>
          <span className="w-3.5" />
          Add space after paragraph
        </button>
      ) : (
        <button type="button" role="menuitem" className={ROW} onClick={() => set({ spaceAfter: 0 })}>
          <span className="w-3.5" />
          Remove space after paragraph
        </button>
      )}
      <span aria-hidden className="my-1 h-px bg-line" />
      <button type="button" role="menuitem" className={ROW} onClick={onOpenSettings}>
        <span className="w-3.5" />
        Paragraph settings…
        <span className="ml-auto text-[11px] text-ink-600">Ctrl+Alt+P</span>
      </button>
      <p className="px-2.5 pt-1 pb-1.5 text-[11.5px] text-ink-600">
        Applies to the selected paragraphs. Their style keeps its own spacing.
      </p>
    </div>
  );
}

// ------------------------------------------------------------- the dialog

type Special = "none" | "first" | "hanging";

const INPUT =
  "h-[30px] w-full rounded-md border border-line bg-paper px-2 text-[13px] text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none";

function Field({ label, unit, children }: { label: string; unit?: string; children: React.ReactElement }) {
  return (
    <label className="grid gap-1 text-[12px] text-ink-600">
      <span aria-hidden>{label}</span>
      <span className="flex items-center gap-1.5">
        {/* Named by the label alone, not its unit: "Left", not "Left in". */}
        {cloneElement(children as React.ReactElement<{ "aria-label"?: string }>, { "aria-label": label })}
        {unit && <span className="text-[12px] text-ink-600">{unit}</span>}
      </span>
    </label>
  );
}

const toNum = (raw: string): number | null => (raw.trim() === "" || !Number.isFinite(Number(raw)) ? null : Number(raw));
const show = (v: number | null | undefined) => (v == null ? "" : String(Math.round(v * 100) / 100));

/**
 * The Paragraph dialog: indents, spacing, line spacing and tab stops for the
 * selected paragraphs, with a preview. Nothing changes until Apply, which is
 * one undo step.
 */
export function ParagraphDialog({
  editor,
  open,
  onOpenChange,
}: {
  editor: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const [special, setSpecial] = useState<Special>("none");
  const [by, setBy] = useState("");
  const [before, setBefore] = useState("");
  const [after, setAfter] = useState("");
  const [line, setLine] = useState("");
  const [stops, setStops] = useState<TabStop[]>([]);
  const [stopPos, setStopPos] = useState("");
  const [stopAlign, setStopAlign] = useState<TabAlign>("left");
  const [count, setCount] = useState(1);
  // Only what was changed here is applied: paragraphs whose indents differ
  // keep their own unless the indents are edited.
  const [touched, setTouched] = useState<Set<"indent" | "space" | "line" | "tabs">>(new Set());
  const touch = (k: "indent" | "space" | "line" | "tabs") => setTouched((t) => new Set(t).add(k));

  // Read the selection each time it opens.
  useEffect(() => {
    if (!open) return;
    const f = sharedFormat(editor.state);
    const first = f.indentFirst ?? 0;
    // Word's Left is where the first line of a hanging paragraph starts.
    setLeft(show(first < 0 ? (f.indentLeft ?? 0) + first : f.indentLeft));
    setRight(show(f.indentRight));
    setSpecial(first > 0 ? "first" : first < 0 ? "hanging" : "none");
    setBy(first ? show(Math.abs(first)) : "");
    setBefore(show(f.spaceBefore));
    setAfter(show(f.spaceAfter));
    setLine(show(f.lineHeight));
    setStops(f.tabStops ?? []);
    setCount(selectedParagraphs(editor.state).length);
    setTouched(new Set());
  }, [open, editor]);

  /** Everything the form says, for the preview. */
  const result = (): Partial<ParagraphFormat> => {
    const l = toNum(left) ?? 0;
    const b = special === "none" ? 0 : (toNum(by) ?? 0);
    return {
      indentLeft: special === "hanging" ? l + b : l,
      indentFirst: special === "hanging" ? -b : special === "first" ? b : null,
      indentRight: toNum(right),
      spaceBefore: toNum(before),
      spaceAfter: toNum(after),
      lineHeight: toNum(line),
      tabStops: stops.length ? stops : null,
    };
  };

  /** Only the parts changed here. */
  const patch = (): Partial<ParagraphFormat> => {
    const all = result();
    const out: Partial<ParagraphFormat> = {};
    if (touched.has("indent")) Object.assign(out, { indentLeft: all.indentLeft, indentFirst: all.indentFirst, indentRight: all.indentRight });
    if (touched.has("space")) Object.assign(out, { spaceBefore: all.spaceBefore, spaceAfter: all.spaceAfter });
    if (touched.has("line")) out.lineHeight = all.lineHeight;
    if (touched.has("tabs")) out.tabStops = all.tabStops;
    return out;
  };

  const addStop = () => {
    const pos = toNum(stopPos);
    if (pos == null || pos < 0 || pos > 10) return;
    setStops((s) => [...s.filter((x) => Math.abs(x.pos - pos) > 0.005), { pos, align: stopAlign }].sort((a, b) => a.pos - b.pos));
    touch("tabs");
    setStopPos("");
  };

  const apply = () => {
    const p = patch();
    if (Object.keys(p).length) editor.chain().focus().setParagraphFormat(p).run();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[540px]">
        <DialogHeader>
          <DialogTitle>Paragraph</DialogTitle>
          <DialogDescription>Indents, spacing and tab stops for the selected text, on top of its style.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            apply();
          }}
        >
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-micro font-bold tracking-wide text-ink-600">INDENTS</legend>
            <div className="grid grid-cols-4 items-end gap-3">
              <Field label="Left" unit="in">
                <input className={INPUT} inputMode="decimal" value={left} onChange={(e) => { setLeft(e.target.value); touch("indent"); }} />
              </Field>
              <Field label="Right" unit="in">
                <input className={INPUT} inputMode="decimal" value={right} onChange={(e) => { setRight(e.target.value); touch("indent"); }} />
              </Field>
              <Field label="Special">
                <select className={INPUT} value={special} onChange={(e) => {
                    setSpecial(e.target.value as Special);
                    touch("indent");
                  }}>
                  <option value="none">None</option>
                  <option value="first">First line</option>
                  <option value="hanging">Hanging</option>
                </select>
              </Field>
              <Field label="By" unit="in">
                <input
                  className={INPUT}
                  inputMode="decimal"
                  disabled={special === "none"}
                  value={by}
                  onChange={(e) => { setBy(e.target.value); touch("indent"); }}
                />
              </Field>
            </div>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-micro font-bold tracking-wide text-ink-600">SPACING</legend>
            <div className="grid grid-cols-[1fr_1fr_1.5fr] items-end gap-3">
              <Field label="Before" unit="pt">
                <input className={INPUT} inputMode="decimal" value={before} onChange={(e) => { setBefore(e.target.value); touch("space"); }} />
              </Field>
              <Field label="After" unit="pt">
                <input className={INPUT} inputMode="decimal" value={after} onChange={(e) => { setAfter(e.target.value); touch("space"); }} />
              </Field>
              <Field label="Line spacing">
                <select className={INPUT} value={line} onChange={(e) => { setLine(e.target.value); touch("line"); }}>
                  <option value="">As the style says</option>
                  {LINE_SPACINGS.map(([v, l]) => (
                    <option key={l} value={String(v)}>
                      {l}
                    </option>
                  ))}
                  {line && !LINE_SPACINGS.some(([v]) => String(v) === line) && <option value={line}>{line}</option>}
                </select>
              </Field>
            </div>
          </fieldset>

          <fieldset className="grid gap-2">
            <legend className="mb-2 text-micro font-bold tracking-wide text-ink-600">TAB STOPS</legend>
            {stops.length > 0 && (
              <ul aria-label="Tab stops" className="grid gap-0.5">
                {stops.map((s) => (
                  <li key={s.pos} className="grid h-[30px] grid-cols-[90px_110px_1fr] items-center gap-2 rounded-md px-2 text-[13px]">
                    <span>{show(s.pos)} in</span>
                    <span className="text-ink-600 capitalize">{s.align === "center" ? "Centre" : s.align}</span>
                    <button
                      type="button"
                      aria-label={`Remove the tab stop at ${show(s.pos)} in`}
                      onClick={() => {
                        setStops((all) => all.filter((x) => x !== s));
                        touch("tabs");
                      }}
                      className="justify-self-end rounded-sm px-1 text-[12.5px] text-ink-600 hover:text-carmine-700 focus-visible:outline-2 focus-visible:outline-carmine-500"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="grid grid-cols-[110px_130px_auto] items-end gap-2">
              <Field label="Position" unit="in">
                <input
                  className={INPUT}
                  inputMode="decimal"
                  value={stopPos}
                  onChange={(e) => setStopPos(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addStop();
                    }
                  }}
                />
              </Field>
              <Field label="Alignment">
                <select className={INPUT} value={stopAlign} onChange={(e) => setStopAlign(e.target.value as TabAlign)}>
                  <option value="left">Left</option>
                  <option value="center">Centre</option>
                  <option value="right">Right</option>
                  <option value="decimal">Decimal</option>
                </select>
              </Field>
              <Button type="button" variant="outline" size="sm" onClick={addStop}>
                Add
              </Button>
            </div>
            <p className="text-[12px] text-ink-600">Without stops of its own, Tab moves to every 0.5 in.</p>
          </fieldset>

          <div
            aria-label="Preview"
            className="rounded-lg bg-page px-3.5 py-3 font-serif text-[12.5px] leading-normal text-page-ink shadow-[inset_0_0_0_1px_var(--color-line)]"
          >
            <p style={cssObject(formatCss(result()))}>
              Preview: the selected paragraph with these settings. Nothing changes until Apply, and Ctrl+Z undoes it
              in one step.
            </p>
          </div>

          <DialogFooter className="items-center">
            <span className="mr-auto text-[12px] text-ink-600">
              {count} paragraph{count === 1 ? "" : "s"} selected · one undo step
            </span>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit">Apply</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** "margin-left: 1in; line-height: 1.5" as a React style object. */
function cssObject(css: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const decl of css.split(";")) {
    const [prop, value] = decl.split(":").map((s) => s?.trim());
    if (prop && value) out[prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value;
  }
  return out;
}
