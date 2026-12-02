"use client";

import type { Editor } from "@tiptap/react";
import { FileTextIcon, StickyNoteIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { pageAt, pageCount, pagesOf } from "@/lib/editor/pagination";
import { cn } from "@/lib/utils";

/** How the document is shown: as pages, or as one continuous sheet. */
export type DocumentView = "page" | "continuous";

const STORAGE_KEY = "folium.editor.view";

function readStored(): DocumentView {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "continuous" ? "continuous" : "page";
  } catch {
    // Storage can be unavailable (private windows, embedded frames).
    return "page";
  }
}

/** The view, remembered per browser. Page view the first time: it is what
 *  prints, and what people expect from a word processor. */
export function useDocumentView() {
  // Page view until the stored choice is read, so the server render and the
  // first client render agree.
  const [view, setViewState] = useState<DocumentView>("page");

  useEffect(() => setViewState(readStored()), []);

  const setView = useCallback((next: DocumentView) => {
    setViewState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Not remembered, still switched.
    }
  }, []);

  return { view, setView };
}

/** Switches view without moving the reader: the caret keeps its selection and
 *  its height on screen, however much the pages above it grow or shrink. */
export function switchView(editor: Editor, view: DocumentView) {
  const head = editor.state.selection.head;
  let before: number | null = null;
  try {
    before = editor.view.coordsAtPos(head).top;
  } catch {
    // Not laid out yet: nothing to keep in place.
  }
  editor.commands.setPagination({ enabled: view === "page" });
  if (before == null) return;
  // Two frames: one for the pagination to measure and draw, one for the
  // layout that follows.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      try {
        const after = editor.view.coordsAtPos(editor.state.selection.head).top;
        window.scrollBy(0, after - before!);
      } catch {
        // The editor went away in between.
      }
    }),
  );
}

/** "Page 3 of 9": the page holding the caret. Page view only. */
export function PageIndicator({ editor }: { editor: Editor | null }) {
  if (!editor) return null;
  const pages = pageCount(editor.state);
  const page = pageAt(editor.state, editor.state.selection.head);
  if (pages == null || page == null) return null;
  return (
    <span data-testid="page-indicator">
      Page {page} of {pages}
    </span>
  );
}

/** The Page | Continuous switch in the status bar. */
export function ViewToggle({
  view,
  onChange,
  className,
}: {
  view: DocumentView;
  onChange: (view: DocumentView) => void;
  className?: string;
}) {
  const option = (value: DocumentView, label: string, Icon: typeof FileTextIcon) => (
    <button
      type="button"
      aria-pressed={view === value}
      onClick={() => onChange(value)}
      className={cn(
        "inline-flex h-[22px] items-center gap-1.5 rounded-[5px] px-2 text-micro transition-colors",
        "focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
        view === value
          ? "bg-paper font-semibold text-ink-900 shadow-sm"
          : "text-ink-600 hover:text-ink-900",
      )}
    >
      <Icon className="size-3.5" aria-hidden />
      {label}
    </button>
  );

  return (
    <div className={cn("items-center gap-2", className)}>
      <span id="document-view-label" className="text-micro text-ink-600">
        View
      </span>
      <div
        role="group"
        aria-labelledby="document-view-label"
        className="inline-flex gap-0.5 rounded-[7px] border border-line bg-neutral-100 p-0.5"
      >
        {option("page", "Page", StickyNoteIcon)}
        {option("continuous", "Continuous", FileTextIcon)}
      </div>
    </div>
  );
}

/** The sheets of paper behind the text in page view: one white page per page,
 *  each its own section's size, with the canvas showing between them. Drawn
 *  from the pagination's count, not measured: page n starts where the pages
 *  before it and their gaps end, which is exactly where the pagination puts
 *  its text. */
export function PaperLayer({
  editor,
  sheetWidth,
  sections,
}: {
  editor: Editor | null;
  sheetWidth: number | null;
  /** Each section's page, read from the document as it is now. */
  sections: { pageWidth: number; pageHeight: number }[];
}) {
  if (!editor) return null;
  const pages = pagesOf(editor.state);
  if (!pages) return null;
  const gap = pages.sections[0]?.gap ?? 24;
  let top = 0;
  return (
    <div aria-hidden className="folium-paper-layer">
      {pages.pageSections.map((section, i) => {
        const g = sections[section] ?? sections[0] ?? pages.sections[0];
        const style: React.CSSProperties = { top, height: g.pageHeight };
        if (sheetWidth != null && g.pageWidth != null) {
          style.left = (sheetWidth - g.pageWidth) / 2;
          style.width = g.pageWidth;
        }
        top += g.pageHeight + gap;
        return <div key={i} className="folium-paper" style={style} />;
      })}
    </div>
  );
}
