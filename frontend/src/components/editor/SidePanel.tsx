"use client";

import { XIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/** The panels that open beside the document. One at a time (Frontend
 *  Specification §2.6): two side by side would squeeze the page to a column. */
export type PanelId = "comments" | "review" | "attachments" | "layout" | "format";

const STORAGE_KEY = "folium.editor.panel";

function readStored(available: PanelId[]): PanelId | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "none") return null;
    if (stored && (available as string[]).includes(stored)) return stored as PanelId;
  } catch {
    // Storage can be unavailable (private windows, embedded frames): fall through.
  }
  return available.includes("comments") ? "comments" : null;
}

/** Which panel is open, remembered per browser so a reader who closes Comments
 *  is not handed them again on every document. Comments are open the first
 *  time: discussion is part of reading a document. */
export function usePanel(available: PanelId[]) {
  // Comments until the stored choice is read, so the server render and the
  // first client render agree.
  const [panel, setPanelState] = useState<PanelId | null>(
    available.includes("comments") ? "comments" : null,
  );
  const key = available.join(",");

  useEffect(() => {
    setPanelState(readStored(key.split(",") as PanelId[]));
  }, [key]);

  const setPanel = useCallback((next: PanelId | null) => {
    setPanelState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ?? "none");
    } catch {
      // Not remembered, still shown.
    }
  }, []);

  const toggle = useCallback(
    (id: PanelId) => setPanel(panel === id ? null : id),
    [panel, setPanel],
  );

  return { panel, setPanel, toggle };
}

/** The frame around whichever panel is open. The panel brings its own heading;
 *  this adds the close button and Escape. */
export function SidePanel({
  label,
  onClose,
  className,
  children,
}: {
  label: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <aside
      aria-label={`${label} panel`}
      data-print-hide
      onKeyDown={(event) => {
        if (event.key === "Escape" && !event.defaultPrevented) {
          event.stopPropagation();
          onClose();
        }
      }}
      className={cn(
        "relative flex w-full shrink-0 flex-col border-line bg-paper lg:w-[360px] lg:border-l",
        className,
      )}
    >
      <div className="absolute top-2 right-2 z-10">
        <IconButton label={`Close ${label.toLowerCase()}`} shortcut="Esc" size="icon-sm" onClick={onClose}>
          <XIcon />
        </IconButton>
      </div>
      {/* Room on the right of the panel's own heading row for the close button. */}
      <div className="min-h-0 flex-1 overflow-y-auto [&_section>:first-child]:pr-10">{children}</div>
    </aside>
  );
}
