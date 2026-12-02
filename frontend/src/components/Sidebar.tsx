"use client";

import { FileTextIcon, StarIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { FolderNav } from "@/components/folders/FolderNav";
import type { Folder } from "@/lib/api/types";
import { cn } from "@/lib/utils";

/** The places a document can be, in the order someone looks for one.
 *
 * Deliberately short. A sidebar earns its width by being scannable without
 * reading, and every entry added past about six makes the others harder to
 * find rather than the app more capable.
 */
const LINKS = [
  { href: "/dashboard", label: "Documents", icon: FileTextIcon },
  { href: "/starred", label: "Starred", icon: StarIcon },
  { href: "/trash", label: "Trash", icon: Trash2Icon },
];

export function Sidebar({ folders }: { folders: Folder[] }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // /dashboard?folder=x is still /dashboard, so without this both "Documents"
  // and the folder would read as the current section.
  const filtered = pathname === "/dashboard" && searchParams.has("folder");

  return (
    // data-print-hide: printing is PDF export, and navigation is not part of
    // the document. The sidebar arrived after print support and was missed
    // (#45), so every PDF carried it in a column beside a squeezed document.
    <nav aria-label="Sections" className="shrink-0 sm:w-52" data-print-hide>
      <ul className="flex gap-1 sm:flex-col">
        {LINKS.map((link) => {
          const active =
            pathname === link.href && !(filtered && link.href === "/dashboard");
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                // Not prefetched, and this is load-bearing rather than a
                // micro-optimisation. The sidebar renders on every page,
                // including the editor, so Next would prefetch the dashboard
                // while a document is open — before it is renamed — and then
                // serve that copy from the client Router Cache when the link is
                // clicked, showing the old title. The editor's own back link
                // carries the same `prefetch={false}` for exactly this reason,
                // and the e2e that covers renaming caught this the moment the
                // sidebar started shadowing it.
                prefetch={false}
                // aria-current, not a colour alone: which section you are in is
                // information, and a screen reader has no other way to learn it.
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-3 py-2 text-body transition-colors",
                  active
                    ? "bg-carmine-100 font-semibold text-carmine-700"
                    : "text-ink-600 hover:bg-carmine-50 hover:text-ink-900",
                )}
              >
                <link.icon className="size-4 shrink-0" aria-hidden />
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>

      <FolderNav folders={folders} />
    </nav>
  );
}
