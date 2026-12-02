"use client"

import * as React from "react"
import { DropdownMenu as MenuPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

/**
 * Menus: arrow keys move, typing jumps, shortcuts sit on the right, and a
 * destructive item comes last in carmine-700.
 */
const Menu = MenuPrimitive.Root
const MenuTrigger = MenuPrimitive.Trigger

function MenuContent({ className, align = "start", ...props }: React.ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        data-slot="menu"
        align={align}
        sideOffset={4}
        className={cn(
          "z-50 min-w-56 rounded-md border border-line bg-paper p-1 text-body text-ink-900 shadow-pop outline-none",
          className
        )}
        {...props}
      />
    </MenuPrimitive.Portal>
  )
}

function MenuItem({
  shortcut,
  destructive,
  className,
  children,
  ...props
}: React.ComponentProps<typeof MenuPrimitive.Item> & { shortcut?: string; destructive?: boolean }) {
  return (
    <MenuPrimitive.Item
      data-slot="menu-item"
      className={cn(
        "flex cursor-default items-center justify-between gap-6 rounded-sm px-2.5 py-1.5 outline-none select-none data-highlighted:bg-carmine-50 data-disabled:opacity-45",
        destructive && "text-carmine-700",
        className
      )}
      {...props}
    >
      <span className="flex items-center gap-2">{children}</span>
      {shortcut && <span className="text-small text-ink-600">{shortcut.split("+").join(" ")}</span>}
    </MenuPrimitive.Item>
  )
}

function MenuSeparator({ className, ...props }: React.ComponentProps<typeof MenuPrimitive.Separator>) {
  return <MenuPrimitive.Separator className={cn("my-1 h-px bg-line", className)} {...props} />
}

export { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger }
