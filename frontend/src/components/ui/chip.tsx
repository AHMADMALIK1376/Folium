import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { XIcon } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * A small pill that shows state at a glance.
 *
 * - mode: a mode that is on (Suggesting, Focus). Always dismissible: Folium has
 *   no hidden modes, so every mode chip carries the ✕ that turns it off.
 * - style: the paragraph style under the cursor; opens the Format Inspector.
 * - ai: AI status (mint).
 * - status: Saved, Offline and the like.
 */
const chipVariants = cva(
  "inline-flex h-[22px] items-center gap-1 rounded-pill px-2 text-micro whitespace-nowrap",
  {
    variants: {
      variant: {
        mode: "bg-carmine-100 text-carmine-700",
        style: "border border-line bg-paper text-ink-600",
        ai: "bg-mint-100 text-mint-700",
        status: "border border-line bg-paper text-ink-900",
      },
    },
    defaultVariants: { variant: "status" },
  }
)

type ChipProps = React.ComponentProps<"span"> &
  VariantProps<typeof chipVariants> & {
    /** Mode chips: turns the mode off. Renders the ✕ button. */
    onDismiss?: () => void
    /** Status chips: a coloured dot before the text. */
    tone?: "success" | "warning" | "danger"
  }

const DOT = { success: "bg-success", warning: "bg-warning", danger: "bg-danger" } as const

function Chip({ variant, onDismiss, tone, className, children, ...props }: ChipProps) {
  const name = typeof children === "string" ? children : "mode"
  return (
    <span data-slot="chip" data-variant={variant ?? "status"} className={cn(chipVariants({ variant }), className)} {...props}>
      {tone && <span aria-hidden className={cn("size-1.5 rounded-pill", DOT[tone])} />}
      {children}
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={`Turn off ${name}`}
          className="-mr-1 inline-flex size-4 items-center justify-center rounded-pill hover:bg-carmine-500/15 focus-visible:outline-2 focus-visible:outline-carmine-500"
        >
          <XIcon className="size-3" aria-hidden />
        </button>
      )}
    </span>
  )
}

export { Chip, chipVariants }
