"use client";

import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import {
  formatOf,
  PX_PER_IN,
  selectedParagraphs,
  sortStops,
  type ParagraphFormat,
  type TabStop,
} from "@/lib/editor/paragraphFormat";

/** Where things are, in px from the ruler's own left edge. */
type Layout = {
  /** The sheet the caret is on. */
  sheetLeft: number;
  sheetWidth: number;
  /** The caret paragraph's text column (the page margins, or a list's). */
  colLeft: number;
  colRight: number;
  format: ParagraphFormat;
};

type Drag =
  | { kind: "first" | "left" | "right"; x: number }
  | { kind: "tab"; index: number; x: number; off: boolean }
  | null;

const SNAP = PX_PER_IN / 16;
const snap = (px: number, step = SNAP) => Math.round(px / step) * step;
// Four places: sixteenths of an inch stay exact (0.0625), so steps never drift.
const inches = (px: number) => Math.round((px / PX_PER_IN) * 10000) / 10000;

function layoutOf(editor: Editor, row: HTMLElement | null): Layout | null {
  if (!row) return null;
  const paras = selectedParagraphs(editor.state);
  if (!paras.length) return null;
  const dom = editor.view.nodeDOM(paras[0].pos) as HTMLElement | null;
  const column = dom?.parentElement;
  const sheet = dom?.closest(".folium-page") as HTMLElement | null;
  if (!dom || !column || !sheet) return null;
  const base = row.getBoundingClientRect().left;
  const s = sheet.getBoundingClientRect();
  const c = column.getBoundingClientRect();
  const cs = getComputedStyle(column);
  const sheetWidthVar = parseFloat(getComputedStyle(sheet).getPropertyValue("--folium-sheet-width"));
  return {
    sheetLeft: s.left - base,
    sheetWidth: Number.isFinite(sheetWidthVar) && sheetWidthVar > 0 ? sheetWidthVar : s.width,
    colLeft: c.left - base + parseFloat(cs.paddingLeft || "0"),
    colRight: c.right - base - parseFloat(cs.paddingRight || "0"),
    format: formatOf(paras[0].node),
  };
}

function Marker({
  label,
  x,
  up,
  value,
  onKey,
  onPointerDown,
}: {
  label: string;
  x: number;
  up: boolean;
  value: number;
  onKey: (delta: number) => void;
  onPointerDown: (event: React.PointerEvent) => void;
}) {
  return (
    <span
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={`${Math.round(value * 100) / 100} in`}
      aria-orientation="horizontal"
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 1 / 8 : 1 / 16;
        if (event.key === "ArrowLeft") onKey(-step);
        else if (event.key === "ArrowRight") onKey(step);
        else return;
        event.preventDefault();
      }}
      className="absolute flex h-[7px] w-[11px] cursor-ew-resize touch-none focus-visible:rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carmine-500"
      style={{ left: x - 5.5, top: up ? 13 : 1 }}
    >
      <svg width="11" height="7" viewBox="0 0 11 7" aria-hidden>
        <polygon points={up ? "5.5,0 11,7 0,7" : "0,0 11,0 5.5,7"} className="fill-carmine-500" />
      </svg>
    </span>
  );
}

function TabMark({ stop, faded }: { stop: TabStop; faded?: boolean }) {
  const path = {
    left: "M2 1v7h6",
    center: "M5.5 1v7M1 8h9",
    right: "M9 1v7H3",
    decimal: "M5.5 1v7M1 8h9",
  }[stop.align];
  return (
    <svg width="11" height="10" viewBox="0 0 11 10" aria-hidden style={{ opacity: faded ? 0.35 : 1 }}>
      <path d={path} fill="none" className="stroke-ink-900" strokeWidth="1.6" />
      {stop.align === "decimal" && <circle cx="8.5" cy="5" r="1" className="fill-ink-900" />}
      <title>{`${stop.align} tab at ${stop.pos} in`}</title>
    </svg>
  );
}

/**
 * The ruler, above the page in page view: the caret paragraph's indents (▽
 * first line, △ left, △ right) and its tab stops, to drag. Click the ruler to
 * add a left tab; drag one off to remove it. Every change is one undo step,
 * and the markers move with the keyboard too (← →, Shift for bigger steps).
 */
export function Ruler({ editor, scroller }: { editor: Editor; scroller: RefObject<HTMLElement | null> }) {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<Layout | null>(null);
  const [drag, setDrag] = useState<Drag>(null);

  useEffect(() => {
    const refresh = () => setAt(layoutOf(editor, row.current));
    refresh();
    const raf = requestAnimationFrame(refresh);
    editor.on("transaction", refresh);
    window.addEventListener("resize", refresh);
    const s = scroller.current;
    s?.addEventListener("scroll", refresh);
    return () => {
      cancelAnimationFrame(raf);
      editor.off("transaction", refresh);
      window.removeEventListener("resize", refresh);
      s?.removeEventListener("scroll", refresh);
    };
  }, [editor, scroller]);

  // From a drag, back to the text; from the keyboard, focus stays on the
  // marker so the next arrow moves it again.
  const set = useCallback(
    (patch: Partial<ParagraphFormat>, keepFocus = false) =>
      keepFocus
        ? editor.commands.setParagraphFormat(patch)
        : editor.chain().focus(null, { scrollIntoView: false }).setParagraphFormat(patch).run(),
    [editor],
  );

  if (!at) return <div ref={row} aria-hidden className="h-[26px]" />;

  const f = at.format;
  const left = at.colLeft + (f.indentLeft ?? 0) * PX_PER_IN;
  const first = left + (f.indentFirst ?? 0) * PX_PER_IN;
  const right = at.colRight - (f.indentRight ?? 0) * PX_PER_IN;
  const stops = f.tabStops ?? [];

  /** Applies a dragged marker at `x`. */
  const commit = (d: NonNullable<Drag>) => {
    if (d.kind === "first") set({ indentFirst: inches(d.x - left) });
    else if (d.kind === "left") {
      // As Word's hanging marker: the body moves, the first line stays put.
      const nextLeft = Math.max(at.colLeft, d.x);
      set({ indentLeft: inches(nextLeft - at.colLeft), indentFirst: inches(first - nextLeft) });
    } else if (d.kind === "right") set({ indentRight: inches(at.colRight - d.x) });
    else if (d.kind === "tab") {
      const next = stops.filter((_, i) => i !== d.index);
      if (!d.off) next.push({ ...stops[d.index], pos: inches(d.x - at.colLeft) });
      set({ tabStops: next.length ? sortStops(next) : null });
    }
  };

  const startDrag = (kind: "first" | "left" | "right" | "tab", index = 0) => (event: React.PointerEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const base = row.current!.getBoundingClientRect();
    const target = event.currentTarget as HTMLElement;
    target.setPointerCapture(event.pointerId);
    const at0 = (e: PointerEvent | React.PointerEvent) =>
      Math.min(at.colRight, Math.max(at.colLeft - 3 * PX_PER_IN, snap(e.clientX - base.left - at.colLeft) + at.colLeft));
    let current: NonNullable<Drag> =
      kind === "tab" ? { kind, index, x: at0(event), off: false } : { kind, x: at0(event) };
    setDrag(current);
    const move = (e: PointerEvent) => {
      const x = at0(e);
      current = kind === "tab" ? { kind, index, x, off: Math.abs(e.clientY - (base.top + 13)) > 24 } : { kind, x };
      setDrag(current);
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
      setDrag(null);
      commit(current);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  };

  const xOf = (kind: "first" | "left" | "right", x: number) => (drag && drag.kind === kind ? drag.x : x);

  // Inch ticks across the text column, from its left edge.
  const ticks: React.ReactNode[] = [];
  for (let px = 0, i = 0; at.colLeft + px <= at.sheetLeft + at.sheetWidth; px += PX_PER_IN / 8, i++) {
    const h = i % 8 === 0 ? 7 : i % 4 === 0 ? 4 : 2;
    ticks.push(<span key={`t${i}`} className="absolute bottom-1 w-px bg-ink-400" style={{ left: at.colLeft + px, height: h }} />);
    if (i % 8 === 0 && i) {
      ticks.push(
        <span key={`n${i}`} className="absolute top-0.5 text-[9px] text-ink-600" style={{ left: at.colLeft + px - 3 }}>
          {i / 8}
        </span>,
      );
    }
  }

  return (
    <div ref={row} data-print-hide className="relative h-[26px]">
      <div
        role="group"
        aria-label="Ruler"
        className="absolute top-1 h-[22px] rounded-[4px] border border-line bg-neutral-100"
        style={{ left: at.sheetLeft, width: at.sheetWidth }}
        onPointerDown={(event) => {
          // A click on the ruler sets a left tab there.
          if (event.target !== event.currentTarget && !(event.target as HTMLElement).dataset.rulerface) return;
          event.preventDefault();
          const base = row.current!.getBoundingClientRect();
          const x = snap(event.clientX - base.left - at.colLeft, PX_PER_IN / 8);
          if (x <= 0 || at.colLeft + x >= at.colRight) return;
          set({ tabStops: sortStops([...stops, { pos: inches(x), align: "left" }]) });
        }}
      >
        <span
          data-rulerface="1"
          className="absolute inset-y-0 bg-paper"
          style={{ left: at.colLeft - at.sheetLeft, width: Math.max(0, at.colRight - at.colLeft) }}
        />
      </div>
      <div className="pointer-events-none absolute inset-0 top-1">
        {ticks}
      </div>
      {/* Pointers pass through to the ruler, except on the markers. */}
      <div className="pointer-events-none absolute inset-x-0 top-1 h-[22px] [&>*]:pointer-events-auto">
        {stops.map((stop, i) => {
          const dragging = drag && drag.kind === "tab" && drag.index === i;
          const x = dragging ? drag.x : at.colLeft + stop.pos * PX_PER_IN;
          return (
            <span
              key={`${stop.pos}-${stop.align}`}
              role="slider"
              tabIndex={0}
              aria-label={`${stop.align === "center" ? "Centre" : stop.align[0].toUpperCase() + stop.align.slice(1)} tab stop`}
              aria-valuenow={stop.pos}
              aria-valuetext={`${stop.pos} in. Delete removes it`}
              onPointerDown={startDrag("tab", i)}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 1 / 8 : 1 / 16;
                const next = [...stops];
                if (event.key === "Delete" || event.key === "Backspace") next.splice(i, 1);
                else if (event.key === "ArrowLeft") next[i] = { ...stop, pos: Math.max(0, stop.pos - step) };
                else if (event.key === "ArrowRight") next[i] = { ...stop, pos: stop.pos + step };
                else return;
                event.preventDefault();
                set({ tabStops: next.length ? sortStops(next) : null }, true);
              }}
              className="absolute top-[5px] flex h-[10px] w-[11px] cursor-ew-resize touch-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carmine-500"
              style={{ left: x - 5.5 }}
            >
              <TabMark stop={stop} faded={!!(dragging && drag.off)} />
            </span>
          );
        })}
        <Marker
          label="First-line indent"
          x={xOf("first", first)}
          up={false}
          value={(first - at.colLeft) / PX_PER_IN}
          onPointerDown={startDrag("first")}
          onKey={(d) => set({ indentFirst: (f.indentFirst ?? 0) + d }, true)}
        />
        <Marker
          label="Left indent"
          x={xOf("left", left)}
          up
          value={(f.indentLeft ?? 0)}
          onPointerDown={startDrag("left")}
          // From the keyboard the whole paragraph moves; a drag moves the body
          // and leaves the first line, as Word's hanging marker does.
          onKey={(d) => set({ indentLeft: Math.max(0, (f.indentLeft ?? 0) + d) }, true)}
        />
        <Marker
          label="Right indent"
          x={xOf("right", right)}
          up
          value={f.indentRight ?? 0}
          onPointerDown={startDrag("right")}
          onKey={(d) => set({ indentRight: (f.indentRight ?? 0) - d }, true)}
        />
      </div>
    </div>
  );
}
