import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

/**
 * Folium buttons (Frontend Specification §2.4, design system "Button").
 *
 * - default: THE primary action of a view (carmine). At most one per view.
 * - outline / secondary: everything else that matters (paper with a line border).
 * - ghost: quiet actions in toolbars and lists.
 * - ai: an action that calls Claude (mint). Nothing else may use it.
 * - destructive: only what cannot be undone.
 * - link: inline text actions.
 *
 * Sizes: sm 28 px, default 32 px, lg 40 px; icon sizes are square. Icon-only
 * buttons should be IconButton, which requires a label and shows a tooltip.
 */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carmine-500 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-45 aria-invalid:border-danger [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "border-carmine-500 bg-carmine-500 text-on-carmine hover:border-carmine-600 hover:bg-carmine-600",
        outline:
          "border-line bg-paper text-ink-900 hover:bg-carmine-50 aria-expanded:bg-carmine-50",
        secondary:
          "border-line bg-paper text-ink-900 hover:bg-carmine-50 aria-expanded:bg-carmine-50",
        ghost:
          "text-ink-600 hover:bg-carmine-50 hover:text-ink-900 aria-expanded:bg-carmine-50 aria-expanded:text-ink-900",
        ai: "border-mint-700 bg-mint-700 text-on-mint hover:opacity-90",
        destructive:
          "border-carmine-700 bg-carmine-700 text-on-carmine hover:opacity-90",
        link: "text-carmine-500 underline-offset-4 hover:underline hover:text-carmine-600",
      },
      size: {
        default:
          "h-8 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        xs: "h-6 gap-1 rounded-sm px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 px-2.5 text-[13px] [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-10 gap-2 px-4",
        icon: "size-8",
        "icon-xs": "size-6 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-lg": "size-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

const Button = React.forwardRef<
  HTMLButtonElement,
  React.ComponentProps<"button"> &
    VariantProps<typeof buttonVariants> & {
      asChild?: boolean
    }
>(
  (
    { className, variant = "default", size = "default", asChild = false, ...props },
    ref
  ) => {
    const Comp = asChild ? Slot.Root : "button"

    return (
      <Comp
        data-slot="button"
        data-variant={variant}
        data-size={size}
        ref={ref}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
