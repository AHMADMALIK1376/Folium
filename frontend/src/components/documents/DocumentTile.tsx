import Link from "next/link";

import type { DocumentSummary } from "@/lib/api/types";

/** "Edited 2 minutes ago", in words a person says. Server-rendered, so it is
 *  as fresh as the page; precise enough for "which did I touch last?". */
export function editedAgo(iso: string, now = Date.now()): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Edited just now";
  if (minutes < 60) return `Edited ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Edited ${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days === 1) return "Edited yesterday";
  if (days < 7) return `Edited ${days} days ago`;
  return `Edited ${new Date(iso).toLocaleDateString()}`;
}

/** Home's split: the newest `count` as "Continue writing" cards, the rest as
 *  the list. Each document appears once, never in both — two links with the
 *  same name on one page is a screen-reader user's guessing game. Sorted here
 *  rather than trusting the API's order. A folder view is a plain list. */
export function splitForHome<T extends DocumentSummary>(owned: T[], filtering: boolean, count: number) {
  if (filtering) return { cards: [] as T[], rest: owned };
  const recent = [...owned].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
  );
  return { cards: recent.slice(0, count), rest: recent.slice(count) };
}

/** A "Continue writing" card on Home (H1): a first-page preview and the title.
 *  The preview and title are one link, so the whole card opens the document;
 *  its actions sit below, outside the link, so a click on Star stars. */
export function DocumentTile({
  document,
  action,
}: {
  document: DocumentSummary;
  action?: React.ReactNode;
}) {
  return (
    <li className="group flex min-w-0 flex-col overflow-hidden rounded-md border border-line bg-paper transition-colors focus-within:border-carmine-500 hover:border-carmine-500">
      <Link href={`/documents/${document.id}`} className="block focus-visible:outline-none">
        <div aria-hidden className="flex h-36 justify-center border-b border-line bg-canvas pt-4">
          {/* A sheet, not a screenshot: the list carries no content, and a
              picture of lines reads as "a page" at a glance. */}
          <div className="flex w-28 flex-col gap-1.5 bg-page px-2.5 py-3 shadow-page">
            <span className="h-1.5 w-3/5 rounded-full bg-carmine-700/70" />
            <span className="h-[3px] rounded-full bg-line" />
            <span className="h-[3px] rounded-full bg-line" />
            <span className="h-[3px] w-4/5 rounded-full bg-line" />
            <span className="h-[3px] rounded-full bg-line" />
            <span className="h-[3px] w-2/3 rounded-full bg-line" />
          </div>
        </div>
        <span className="block truncate px-3 pt-2.5 text-heading text-ink-900 group-hover:text-carmine-700">
          {document.title}
        </span>
      </Link>
      <span className="block truncate px-3 text-small text-ink-600">{editedAgo(document.updated_at)}</span>
      {action && <div className="flex flex-wrap items-center gap-1 px-2 pt-1 pb-2">{action}</div>}
    </li>
  );
}
