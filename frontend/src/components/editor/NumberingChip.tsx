"use client";

import type { Editor } from "@tiptap/react";
import { ChevronDownIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

import {
  chipLabel,
  chipState,
  listAt,
  previousList,
  type ChipState,
} from "@/lib/editor/listNumbering";
import { cn } from "@/lib/utils";

type Placement = {
  pos: number;
  top: number;
  left: number;
  state: ChipState;
  continueAt: number;
  /** The menu opens leftward when there is no room for it on the right. */
  menuLeft: boolean;
};

/** Where the chip goes for the list at the caret, or null when there is none
 *  or nothing above it to continue: then there is no choice to offer. */
function placementOf(editor: Editor, container: HTMLElement | null): Placement | null {
  if (!container) return null;
  const list = listAt(editor.state);
  if (!list) return null;
  const above = previousList(editor.state.doc, list.pos);
  if (!above) return null;
  const dom = editor.view.nodeDOM(list.pos);
  if (!(dom instanceof HTMLElement)) return null;
  const box = container.getBoundingClientRect();
  const ol = dom.getBoundingClientRect();
  const width = 112;
  const rest = (left: number) => ({
    left,
    state: chipState(list),
    continueAt: above.last + 1,
    menuLeft: left + 270 > box.width - 4,
  });
  // In the margin beside the first number, as Word's AutoCorrect button sits,
  // when the margin is wide enough to hold it on the page.
  const page = dom.closest(".folium-page")?.getBoundingClientRect() ?? box;
  const beside = ol.left - box.left - width - 6;
  if (beside >= page.left - box.left + 4) return { pos: list.pos, top: ol.top - box.top, ...rest(beside) };
  // A narrower margin (an inch, a side panel open, a phone): at the end of the first
  // item's text, where there is space, rather than over the text above.
  const first = list.node.firstChild;
  const end = first?.firstChild ? list.pos + 2 + first.firstChild.nodeSize - 1 : list.pos + 1;
  const line = editor.view.coordsAtPos(Math.min(end, editor.state.doc.content.size));
  const after = line.right - box.left + 12;
  if (after + width <= box.width - 4) return { pos: list.pos, top: line.top - box.top - 2, ...rest(after) };
  // A full line: just below the first item, at the list's left edge.
  return { pos: list.pos, top: line.bottom - box.top + 2, ...rest(Math.max(4, ol.left - box.left)) };
}


/**
 * The numbering chip: beside the first item of a numbered list that has a list
 * above it, it says whether this one continues that list or restarts, and its
 * menu changes that. It is the only place numbering changes — nothing else
 * renumbers a list — and each choice is one undo step.
 *
 * Alt+Shift+N opens it from the keyboard.
 */
export function NumberingChip({ editor, container }: { editor: Editor; container: RefObject<HTMLElement | null> }) {
  const [at, setAt] = useState<Placement | null>(null);
  const [open, setOpen] = useState(false);
  const [startAt, setStartAt] = useState("");
  const chip = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const refresh = () => setAt(placementOf(editor, container.current));
    refresh();
    editor.on("transaction", refresh);
    window.addEventListener("resize", refresh);
    return () => {
      editor.off("transaction", refresh);
      window.removeEventListener("resize", refresh);
    };
  }, [editor, container]);

  // A different list, or none: the menu was about the old one.
  const pos = at?.pos ?? null;
  useEffect(() => setOpen(false), [pos]);

  const close = useCallback(
    (refocus = true) => {
      setOpen(false);
      if (refocus) editor.commands.focus(null, { scrollIntoView: false });
    },
    [editor],
  );

  const openMenu = useCallback(() => {
    if (!at) return;
    setStartAt(String(at.state.start));
    setOpen(true);
  }, [at]);

  // Alt+Shift+N: the chip, from the keyboard.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.code === "KeyN") {
        if (!at) return;
        event.preventDefault();
        openMenu();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [at, openMenu]);

  // Focus into the menu when it opens, so the keyboard can reach it.
  useEffect(() => {
    if (open) menu.current?.querySelector<HTMLElement>("[role=menuitemradio]")?.focus();
  }, [open]);

  if (!at) return null;

  const choose = (run: () => boolean) => {
    run();
    close();
  };
  const set = () => {
    const n = Number(startAt);
    if (!Number.isInteger(n) || n < 0 || n > 9999) return;
    choose(() => editor.commands.restartList(n, at.pos));
  };
  const items: { label: string; sub: string; on: boolean; run: () => boolean }[] = [
    {
      label: "Continue numbering",
      sub: `${at.continueAt}, ${at.continueAt + 1}, ${at.continueAt + 2} — after the list above`,
      on: at.state.kind === "continues",
      run: () => editor.commands.continueList(at.pos),
    },
    {
      label: "Restart at 1",
      sub: "1, 2, 3",
      on: at.state.kind === "restarts",
      run: () => editor.commands.restartList(1, at.pos),
    },
  ];

  return (
    <div
      data-print-hide
      className="absolute z-40 print:hidden"
      style={{ top: at.top, left: at.left }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          close();
          chip.current?.focus();
        }
      }}
    >
      <button
        ref={chip}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`List numbering: ${chipLabel(at.state)}`}
        // The caret stays in the list: the chip is about the list it is in.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => (open ? close() : openMenu())}
        className="inline-flex h-[22px] items-center gap-1 rounded-full border border-carmine-500 bg-carmine-50 px-2 text-[11.5px] font-semibold whitespace-nowrap text-carmine-700 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-carmine-500"
      >
        {chipLabel(at.state)}
        <ChevronDownIcon className="size-3" aria-hidden />
      </button>

      {open && (
        <>
          {/* A scrim on a phone, where the menu is a sheet from the bottom. */}
          <button
            type="button"
            aria-label="Close numbering"
            tabIndex={-1}
            onClick={() => close()}
            className="fixed inset-0 z-40 hidden bg-ink-900/30 max-sm:block"
          />
          <div
            ref={menu}
            role="menu"
            aria-label="Numbering"
            className={cn(
              at.menuLeft ? "right-0" : "left-0",
              "absolute top-7 z-50 w-[270px] rounded-[10px] border border-line bg-paper p-1.5 shadow-pop",
              "max-sm:fixed max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-auto max-sm:rounded-b-none max-sm:p-3 max-sm:pb-6",
            )}
            onKeyDown={(event) => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              const all = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitemradio], input, [data-set]") ?? [])];
              const i = all.indexOf(document.activeElement as HTMLElement);
              const next = all[(i + (event.key === "ArrowDown" ? 1 : all.length - 1)) % all.length];
              event.preventDefault();
              next?.focus();
            }}
          >
            <span aria-hidden className="mx-auto mb-2 hidden h-1 w-9 rounded-full bg-line max-sm:block" />
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitemradio"
                aria-checked={item.on}
                onClick={() => choose(item.run)}
                className={cn(
                  "flex w-full flex-col items-start gap-0.5 rounded-md px-2.5 py-[7px] text-left hover:bg-carmine-50 focus-visible:bg-carmine-50 focus-visible:outline-none",
                  item.on && "bg-carmine-50",
                )}
              >
                <span className={cn("text-[13.5px] text-ink-900", item.on && "font-semibold")}>
                  {item.on ? "✓ " : ""}
                  {item.label}
                </span>
                <span className="text-[11.5px] text-ink-600">{item.sub}</span>
              </button>
            ))}
            <form
              className="flex items-center gap-2 px-2.5 py-[7px]"
              onSubmit={(event) => {
                event.preventDefault();
                set();
              }}
            >
              <label htmlFor="folium-start-at" className="flex-1 text-[13.5px] text-ink-900">
                {at.state.kind === "starts" ? "✓ " : ""}Start at
              </label>
              <input
                id="folium-start-at"
                type="number"
                inputMode="numeric"
                min={0}
                max={9999}
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
                className="h-7 w-14 rounded-md border border-line bg-paper px-2 text-[13px] text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none"
              />
              <button
                type="submit"
                data-set
                className="h-7 rounded-md border border-line bg-paper px-2.5 text-[12.5px] font-semibold text-ink-900 hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
              >
                Set
              </button>
            </form>
            <p className="mx-2.5 mt-1 mb-1.5 text-[11.5px] text-ink-600">
              Only changes when you choose here. Ctrl+Z undoes it.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
