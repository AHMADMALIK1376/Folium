import Link from "next/link";

import { editedAgo } from "@/components/documents/DocumentTile";
import type { DocumentSummary } from "@/lib/api/types";

export function DocumentCard({
  document,
  action,
}: {
  document: DocumentSummary;
  action?: React.ReactNode;
}) {
  // Stacked below sm, in a row above it. A dashboard card carries a title, a
  // folder control, a star and a delete button; side by side on a 375px screen
  // they ran 26px past the edge and made the whole page pan sideways. Measured
  // rather than guessed — e2e/mobile.spec.ts asserts it.
  return (
    <li className="flex flex-col gap-2 border-b border-line bg-paper px-4 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {/* The editor arrives in 2C-ii; the link is correct now and will
            resolve then. */}
        <Link
          href={`/documents/${document.id}`}
          className="block truncate text-body font-medium text-ink-900 hover:text-carmine-700"
        >
          {document.title}
        </Link>
        <p className="mt-0.5 text-small text-ink-600">{editedAgo(document.updated_at)}</p>
      </div>
      {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
    </li>
  );
}
