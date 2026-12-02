"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

/**
 * Toasts confirm what just happened and offer the way back: bottom centre,
 * five seconds, paused while the pointer or focus is on them. Every automatic
 * change and every reversible delete gets one with Undo.
 */
export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastOptions {
  message: string
  actions?: ToastAction[]
  /** Milliseconds before it goes; default 5000. */
  duration?: number
}

interface ToastItem extends ToastOptions {
  id: number
}

const ToastContext = React.createContext<((options: ToastOptions) => void) | null>(null)

export const TOAST_DURATION = 5000

function ToastView({ item, onDone }: { item: ToastItem; onDone: (id: number) => void }) {
  const [paused, setPaused] = React.useState(false)
  const remaining = React.useRef(item.duration ?? TOAST_DURATION)
  const started = React.useRef(Date.now())

  React.useEffect(() => {
    if (paused) return
    started.current = Date.now()
    const timer = setTimeout(() => onDone(item.id), remaining.current)
    return () => {
      clearTimeout(timer)
      remaining.current -= Date.now() - started.current
    }
  }, [paused, item.id, onDone])

  return (
    <div
      role="status"
      data-slot="toast"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="pointer-events-auto flex items-center gap-3 rounded-md bg-ink-900 py-2.5 pr-3 pl-4 text-body text-canvas shadow-pop"
    >
      <span>{item.message}</span>
      {item.actions?.map((action) => (
        <button
          key={action.label}
          type="button"
          onClick={() => {
            action.onClick()
            onDone(item.id)
          }}
          className="rounded-sm px-1 text-[13px] font-semibold underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-carmine-500"
        >
          {action.label}
        </button>
      ))}
    </div>
  )
}

function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([])
  const nextId = React.useRef(1)
  const show = React.useCallback((options: ToastOptions) => {
    const id = nextId.current++
    // Newest last; at most three, so a burst of autoformat never stacks a tower.
    setItems((current) => [...current, { ...options, id }].slice(-3))
  }, [])
  const done = React.useCallback((id: number) => setItems((current) => current.filter((t) => t.id !== id)), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className={cn("pointer-events-none fixed inset-x-0 bottom-6 z-60 flex flex-col items-center gap-2")}
      >
        {items.map((item) => (
          <ToastView key={item.id} item={item} onDone={done} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/** `const toast = useToast(); toast({ message: "Moved to trash", actions: [{ label: "Undo", onClick }] })` */
function useToast() {
  const show = React.useContext(ToastContext)
  if (!show) throw new Error("useToast needs <ToastProvider> above it")
  return show
}

export { ToastProvider, useToast }
