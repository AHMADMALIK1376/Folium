"use client";

import { useState } from "react";
import { XIcon } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { ImportReport } from "@/lib/api/types";

/** The banner E1 shows right after a `.docx` import that couldn't keep
 *  everything, and the report behind its "See what changed" (#67, Screen
 *  Flow plan Figure 6).
 *
 * Amber, the system's one warning colour — the same family the offline
 * indicator uses (design-system reference: "Offline, import warnings").
 * Nothing here is red: nothing failed, and nothing needs fixing before the
 * document is usable.
 *
 * Deliberately absent, not empty, when nothing was dropped — the caller
 * only renders this component at all when `report.issues.length > 0`, and
 * that absence is itself the "yes, everything came through" signal. A
 * banner that showed up to say "0 things couldn't be kept" would have to be
 * read to learn nothing happened; no banner says it without being read.
 */
export function ImportFidelityBanner({
  report,
  onDismiss,
}: {
  report: ImportReport;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  const count = report.issues.length;

  return (
    <>
      <div
        role="status"
        className="flex items-center gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800"
      >
        <WarningIcon className="size-3.5 shrink-0 text-amber-600" />
        <p className="min-w-0 flex-1">
          <span className="font-semibold">
            {count} {count === 1 ? "thing" : "things"} couldn&apos;t be kept
          </span>{" "}
          bringing &ldquo;{report.source_filename}&rdquo; in — formatting folded into the nearest thing the editor
          has.
        </p>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-6.5 shrink-0 rounded-md border border-amber-200 px-2.5 text-[12.5px] font-semibold text-amber-800 hover:bg-amber-100"
        >
          See what changed
        </button>
        <button
          type="button"
          aria-label="Dismiss"
          onClick={onDismiss}
          className="flex size-6.5 shrink-0 items-center justify-center rounded-md text-amber-800 hover:bg-amber-100"
        >
          <XIcon className="size-3.5" aria-hidden />
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-label="Import report" className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-baseline gap-2">
              Import report
              <span className="text-small font-normal text-ink-600">{report.source_filename}</span>
            </DialogTitle>
            <DialogDescription>
              Everything else — headings, lists, tables, images, the header and footer, every footnote&apos;s text —
              came in as it was.
            </DialogDescription>
          </DialogHeader>
          <ul className="flex flex-col">
            {report.issues.map((issue) => (
              <li key={issue.feature} className="flex flex-col gap-0.5 border-b border-line py-2.5 last:border-b-0">
                <span className="flex items-center gap-2 text-[13.5px] font-semibold text-ink-900">
                  {issue.label}
                  {issue.count > 1 && (
                    <span className="rounded-full bg-neutral-100 px-1.5 text-[11.5px] font-bold text-ink-600">
                      {issue.count}
                    </span>
                  )}
                </span>
                <span className="text-[12.5px] leading-snug text-ink-600">{issue.detail}</span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

function WarningIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden {...props}>
      <path d="M12 9v4M12 17h.01M10.3 3.9L2.7 18a2 2 0 0 0 1.8 3h15a2 2 0 0 0 1.8-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    </svg>
  );
}
