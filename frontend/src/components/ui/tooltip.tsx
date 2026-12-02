"use client"

import * as React from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

/** Wrap the app once. 500 ms before a tooltip opens on hover; keyboard focus opens it at once. */
function TooltipProvider({ children }: { children: React.ReactNode }) {
  return (
    <TooltipPrimitive.Provider delayDuration={500} skipDelayDuration={200}>
      {children}
    </TooltipPrimitive.Provider>
  )
}

/** Shortcut text as the keys a person presses, e.g. "Ctrl+B" → Ctrl B. */
function Kbd({ children, className }: { children: string; className?: string }) {
  return (
    <span
      className={cn(
        "rounded-[4px] border border-current/30 px-1 text-micro font-semibold whitespace-nowrap",
        className
      )}
    >
      {children.split("+").join(" ")}
    </span>
  )
}

function Tooltip({
  label,
  shortcut,
  side = "bottom",
  children,
}: {
  label: string
  shortcut?: string
  side?: "top" | "bottom" | "left" | "right"
  children: React.ReactElement
}) {
  // Its own provider as well as the app's: a tooltip rendered outside
  // <Providers> (a test, a portal) still works instead of throwing.
  return (
    <TooltipPrimitive.Provider delayDuration={500} skipDelayDuration={200}>
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          data-slot="tooltip"
          side={side}
          sideOffset={6}
          className="z-60 flex items-center gap-2 rounded-sm bg-ink-900 px-2.5 py-1.5 text-small text-canvas shadow-pop"
        >
          {label}
          {shortcut && <Kbd>{shortcut}</Kbd>}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  )
}

export { Kbd, Tooltip, TooltipProvider }
