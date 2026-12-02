"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type IconButtonProps = Omit<React.ComponentProps<typeof Button>, "size" | "aria-label" | "children"> & {
  /** What the button does. Becomes its accessible name and its tooltip. Required. */
  label: string
  /** Keyboard shortcut shown in the tooltip, e.g. "Ctrl+B". */
  shortcut?: string
  /** A toggle that is on (Bold while the selection is bold). */
  pressed?: boolean
  size?: "icon" | "icon-sm" | "icon-xs" | "icon-lg"
  tooltipSide?: "top" | "bottom" | "left" | "right"
  children: React.ReactNode
}

/**
 * A button that shows only an icon. Folium's rule: every one has a name a
 * screen reader can say and a tooltip that names its shortcut, so `label` is
 * required rather than optional.
 */
const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(
  ({ label, shortcut, pressed, size = "icon", variant = "ghost", tooltipSide, className, children, ...props }, ref) => (
    <Tooltip label={label} shortcut={shortcut} side={tooltipSide}>
      <Button
        ref={ref}
        size={size}
        variant={variant}
        aria-label={shortcut ? `${label} (${shortcut})` : label}
        aria-pressed={pressed}
        className={cn("rounded-sm", pressed && "bg-carmine-100 text-carmine-700 hover:bg-carmine-100", className)}
        {...props}
      >
        {children}
      </Button>
    </Tooltip>
  )
)
IconButton.displayName = "IconButton"

export { IconButton }
