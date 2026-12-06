"use client";

import type { Editor } from "@tiptap/react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { displayNumber, formatPageNumber, slotText, variantsFor, type HeaderFooter } from "@/lib/editor/headerFooter";
import { pageAt, pageCount, pagesOf } from "@/lib/editor/pagination";
import {
  isWellFormedCustomRange,
  resolvePrintRange,
  type PrintRangeMode,
  type PrintRangeSelection,
} from "@/lib/editor/printRange";
import { hidePagesOutsideRange, unhidePages } from "@/lib/editor/printRangeDom";
import type { DocumentView } from "@/components/editor/PageView";

/** Print preview (#69, E12): a paged, read-only look at what Page view will
 *  send to print, with a page range, reached from the Editor's `⋯` menu and
 *  from Export's "Print or save as PDF".
 *
 *  Pagination only measures in Page view (pagination.ts's `enabled` flag), so
 *  the hard rule — a PDF's page count equal to Page view's — holds by
 *  construction only once the document is actually in Page view. This dialog
 *  forces that itself rather than trusting whoever opened it to have done so:
 *  continuous view has no breaks at all to agree with. */
export function PrintPreviewDialog({
  editor,
  open,
  onOpenChange,
  view,
  onRequirePageView,
  documentTitle,
  headerFooter,
}: {
  editor: Editor | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: DocumentView;
  /** Switches the document into Page view; a no-op if it already is. */
  onRequirePageView: () => void;
  documentTitle: string;
  /** The document's own, for the preview's header/footer text. Read from
   *  pageSetup, same as the editor's live headers and footers: the
   *  pagination plugin keeps a copy for painting but exposes no getter. */
  headerFooter: HeaderFooter | null;
}) {
  // Null until pagination has measured at least once since the dialog opened
  // in Page view. "Preparing…" covers the gap: pagination.ts measures in the
  // frame after a change, not inside the same render.
  const [pages, setPages] = useState<number | null>(null);
  const [mode, setMode] = useState<PrintRangeMode>("all");
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(1);

  useEffect(() => {
    if (!open || !editor) {
      setPages(null);
      return;
    }
    if (view !== "page") onRequirePageView();
    // pageCount is non-null the instant Page view turns on — it is not a
    // "still measuring" signal, just a default of one page until the first
    // real layout pass lands. switchView's own two nested animation frames
    // ("one for the pagination to measure and draw, one for the layout that
    // follows") are the actual wait; this mirrors that rather than polling
    // pageCount, so what Print prints is never a page behind the real count.
    setPages(null);
    let cancelled = false;
    requestAnimationFrame(() => {
      if (cancelled) return;
      requestAnimationFrame(() => {
        if (cancelled) return;
        const count = pageCount(editor.state);
        setPages(count);
        if (count != null) setTo((t) => (t > count ? count : t));
      });
    });
    return () => {
      cancelled = true;
    };
    // Re-checks whenever the dialog opens or the editor switches view; the
    // document changing underneath an open preview is covered by the
    // transaction listener below, not by this effect re-running.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editor, view]);

  // The document can change while the dialog is open (typing in another tab,
  // a collaborator's edit): keep the count current rather than printing a
  // stale one.
  useEffect(() => {
    if (!open || !editor) return;
    const onTransaction = () => {
      const count = pageCount(editor.state);
      if (count != null) {
        setPages(count);
        setTo((t) => (t > count ? count : t));
      }
    };
    editor.on("transaction", onTransaction);
    return () => {
      editor.off("transaction", onTransaction);
    };
  }, [open, editor]);

  // Clears any print-hidden decorations left on the editor if the component
  // goes away mid-print (closing the dialog on purpose, to print, is handled
  // by print() itself below — this must not also fire then, or it would
  // unhide before window.print() ever sees the hidden pages).
  useEffect(() => {
    return () => {
      if (editor) unhidePages(editor);
    };
  }, [editor]);

  const currentPage = editor ? (pageAt(editor.state, editor.state.selection.head) ?? 1) : 1;

  const selection: PrintRangeSelection = { mode, from, to };
  const span = pages != null ? resolvePrintRange(selection, pages, currentPage) : null;
  const customValid = mode !== "custom" || pages == null || span != null;

  const previews = useMemo(() => {
    if (!editor || pages == null) return [];
    const info = pagesOf(editor.state);
    if (!info) return [];
    const hf = headerFooter;
    return Array.from({ length: pages }, (_, i) => {
      const n = i + 1;
      const geometry = info.sections[info.pageSections[i] ?? 0] ?? info.sections[0];
      const aspect = geometry.pageWidth && geometry.pageHeight ? geometry.pageWidth / geometry.pageHeight : 8.5 / 11;
      let header = "";
      let footer = "";
      if (hf) {
        const { header: hv, footer: fv } = variantsFor(hf, n);
        const num = displayNumber(hf, n);
        const page = formatPageNumber(num, hf.numbering.format);
        const total = formatPageNumber(displayNumber(hf, pages), hf.numbering.format);
        header = slotText(hf[hv].center.length ? hf[hv].center : hf[hv].left, page, total);
        footer = slotText(hf[fv].center.length ? hf[fv].center : hf[fv].right, page, total);
      }
      return { n, aspect, header, footer };
    });
  }, [editor, pages, headerFooter]);

  const print = () => {
    if (!editor || !span) return;
    hidePagesOutsideRange(editor, span);
    onOpenChange(false);
    // Closed first: the print stylesheet hides the dialog, but an open one is
    // still part of the page and would print over the document (the same
    // reasoning Export's own printToPdf follows).
    window.setTimeout(() => window.print(), 100);
    const cleanup = () => {
      unhidePages(editor);
      window.removeEventListener("afterprint", cleanup);
    };
    window.addEventListener("afterprint", cleanup, { once: true });
    // Some browsers (older Safari among them) never fire afterprint for a
    // print started this way; this is the backstop.
    window.setTimeout(cleanup, 5000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] min-w-[min(960px,95vw)] flex-col gap-0 overflow-hidden p-0 sm:max-w-none">
        <DialogHeader className="border-b border-line px-5 py-3">
          <DialogTitle>Print preview — {documentTitle}</DialogTitle>
          <DialogDescription>
            {pages == null ? "Preparing the preview…" : `${pages} page${pages === 1 ? "" : "s"}`}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1">
          <div className="min-h-0 flex-1 overflow-y-auto bg-neutral-800 p-6">
            {pages == null ? (
              <p className="text-sm text-neutral-300">Preparing the preview…</p>
            ) : (
              <div className="mx-auto flex max-w-[420px] flex-col gap-4">
                {previews.map(({ n, aspect, header, footer }) => (
                  <div
                    key={n}
                    data-testid="print-preview-page"
                    data-page={n}
                    className={
                      "flex flex-col justify-between rounded-sm border bg-paper p-4 text-[11px] text-ink-700 shadow-sm " +
                      (span && n >= span.from && n <= span.to ? "border-carmine-500" : "border-transparent opacity-60")
                    }
                    style={{ aspectRatio: aspect }}
                  >
                    <div className="flex justify-between text-ink-500">
                      <span>{header}</span>
                    </div>
                    <div className="flex justify-between text-ink-500">
                      <span>{footer}</span>
                      <span>
                        Page {n} of {pages}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <aside className="w-[300px] shrink-0 overflow-y-auto border-l border-line bg-paper p-5">
            <h3 className="font-semibold text-ink-900">Print</h3>
            <p className="mt-1 text-sm text-ink-600">
              This is exactly what Page view will send to print, breaks and headers included.
            </p>

            <fieldset className="mt-4 flex flex-col gap-3">
              <legend className="sr-only">Pages to print</legend>
              <Label className="font-normal">
                <input
                  type="radio"
                  name="print-range"
                  checked={mode === "all"}
                  onChange={() => setMode("all")}
                />
                All pages{pages != null ? ` — ${pages} page${pages === 1 ? "" : "s"}` : ""}
              </Label>
              <Label className="font-normal">
                <input
                  type="radio"
                  name="print-range"
                  checked={mode === "current"}
                  onChange={() => setMode("current")}
                />
                Current page — Page {currentPage}
              </Label>
              <Label className="font-normal">
                <input
                  type="radio"
                  name="print-range"
                  checked={mode === "custom"}
                  onChange={() => setMode("custom")}
                />
                Custom range
              </Label>
              {mode === "custom" && (
                <div className="ml-6 flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={pages ?? undefined}
                    aria-label="From page"
                    aria-invalid={!customValid}
                    value={from}
                    className="w-16"
                    onChange={(e) => setFrom(Number(e.target.value))}
                  />
                  <span className="text-ink-500">to</span>
                  <Input
                    type="number"
                    min={1}
                    max={pages ?? undefined}
                    aria-label="To page"
                    aria-invalid={!customValid}
                    value={to}
                    className="w-16"
                    onChange={(e) => setTo(Number(e.target.value))}
                  />
                </div>
              )}
              {mode === "custom" && !customValid && (
                <p role="alert" className="ml-6 text-sm text-danger">
                  {pages != null && (from > pages || to > pages)
                    ? `This document only has ${pages} page${pages === 1 ? "" : "s"}.`
                    : "Enter a range from an earlier page to a later one."}
                </p>
              )}
            </fieldset>

            <div className="mt-6 border-t border-line pt-4">
              <p className="text-sm text-ink-500">
                Paper size, printer and copies come next, in your browser&apos;s own print dialog.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <Button onClick={print} disabled={!span}>
                  Print{span ? ` — ${span.to - span.from + 1} page${span.to - span.from + 1 === 1 ? "" : "s"}` : ""}
                </Button>
                <Button variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
