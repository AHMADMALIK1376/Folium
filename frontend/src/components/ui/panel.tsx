"use client"

import * as React from "react"
import { XIcon } from "lucide-react"

import { IconButton } from "@/components/ui/icon-button"
import { cn } from "@/lib/utils"

/**
 * A side panel that opens beside the document (Comments, Review, History,
 * Ask Folium). One is open at a time; Escape closes it.
 */
function Panel({
  title,
  count,
  tone = "default",
  onClose,
  actions,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"aside">, "title"> & {
  title: string
  /** A count beside the title, e.g. open suggestions. */
  count?: number
  /** "ai" for Ask Folium: mint header and border. */
  tone?: "default" | "ai"
  onClose: () => void
  actions?: React.ReactNode
}) {
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation()
      onClose()
    }
  }
  const ai = tone === "ai"
  return (
    <aside
      data-slot="panel"
      aria-label={title}
      onKeyDown={onKeyDown}
      className={cn(
        "flex w-[360px] max-w-full flex-col border-l bg-paper text-ink-900",
        ai ? "border-mint-400" : "border-line",
        className
      )}
      {...props}
    >
      <header
        className={cn(
          "flex h-12 shrink-0 items-center gap-2 px-4 text-heading",
          ai ? "bg-mint-100 text-mint-700" : "border-b border-line"
        )}
      >
        <h2 className="text-heading">{title}</h2>
        {count !== undefined && (
          <span className="rounded-pill bg-carmine-100 px-1.5 text-micro text-carmine-700">{count}</span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {actions}
          <IconButton label="Close panel" shortcut="Esc" size="icon-sm" onClick={onClose}>
            <XIcon />
          </IconButton>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </aside>
  )
}

export { Panel }
