"use client";

import { useEffect, useState } from "react";

import { AUTOFORMAT_RULES, type AutoformatGroup } from "@/lib/editor/autoformat";
import { loadPreferences, loaded, updatePreferences, usePreferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

/** "Type {1.} then a space", with the typed characters set as code. */
export function HowTo({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\{[^}]+\})/g).map((part, i) =>
        part.startsWith("{") ? (
          <code key={i} className="rounded-sm bg-neutral-100 px-1 py-px font-mono text-[12px] text-ink-900">
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

const GROUPS: AutoformatGroup[] = ["Lists", "Blocks", "Text"];

/**
 * S2's autoformat section: every rule that changes text as you type, in plain
 * words, each with a switch. Saved to the account, so it follows the person
 * into every document and browser.
 */
export function AutoformatSettings() {
  const prefs = usePreferences();
  const [ready, setReady] = useState(loaded());
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    loadPreferences().then(() => setReady(true));
  }, []);

  const off = new Set(prefs.autoformat.off);
  const on = AUTOFORMAT_RULES.filter((r) => !off.has(r.id)).length;

  const save = (nextOff: string[]) => {
    setState("saving");
    updatePreferences((p) => ({ ...p, autoformat: { ...p.autoformat, off: nextOff } })).then(
      () => setState("saved"),
      () => setState("error"),
    );
  };
  const toggle = (id: string) => save(off.has(id) ? [...off].filter((x) => x !== id) : [...off, id]);

  return (
    <section
      aria-labelledby="autoformat-heading"
      className="grid gap-1 rounded-xl border border-line bg-paper px-6 py-5"
    >
      <div className="flex items-baseline gap-3">
        <h2 id="autoformat-heading" className="text-[16px] font-bold text-ink-900">
          Autoformat as you type
        </h2>
        <span className="ml-auto text-small text-ink-600">
          {on} of {AUTOFORMAT_RULES.length} on
        </span>
      </div>
      <p className="mt-1 max-w-[560px] text-[13px] leading-relaxed text-ink-600">
        Folium changes these as you type. The first time each one happens it says so, with Undo and Turn off;
        Ctrl+Z or Backspace straight after always undoes it. These follow your account into every document.
      </p>

      {GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group} className="grid">
          <p className="mt-3.5 mb-1.5 text-micro font-bold tracking-wide text-ink-600 uppercase">{group}</p>
          {AUTOFORMAT_RULES.filter((r) => r.group === group).map((rule) => {
            const isOn = !off.has(rule.id);
            return (
              <div key={rule.id} className="flex min-h-11 items-center gap-3.5 border-t border-line py-1">
                <span className="grid flex-1 gap-0.5">
                  <span id={`af-${rule.id}`} className="text-[14px] font-medium text-ink-900">
                    {rule.name}
                  </span>
                  <span id={`af-${rule.id}-how`} className="text-[12.5px] text-ink-600">
                    <HowTo text={rule.how} />
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isOn}
                  aria-labelledby={`af-${rule.id}`}
                  aria-describedby={`af-${rule.id}-how`}
                  disabled={!ready}
                  onClick={() => toggle(rule.id)}
                  className={cn(
                    "relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-carmine-500 disabled:opacity-50",
                    isOn ? "bg-carmine-500" : "bg-neutral-100 shadow-[inset_0_0_0_1px_var(--color-line)]",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "absolute top-0.5 size-3.5 rounded-full transition-all",
                      isOn ? "left-[14px] bg-paper" : "left-0.5 bg-ink-600",
                    )}
                  />
                </button>
              </div>
            );
          })}
        </div>
      ))}

      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!ready || on === 0}
          onClick={() => save(AUTOFORMAT_RULES.map((r) => r.id))}
          className="h-8 rounded-md border border-line bg-paper px-3 text-[13px] text-ink-900 hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500 disabled:opacity-50"
        >
          Turn all off
        </button>
        <button
          type="button"
          disabled={!ready || off.size === 0}
          onClick={() => save([])}
          className="h-8 rounded-md border border-line bg-paper px-3 text-[13px] text-ink-900 hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500 disabled:opacity-50"
        >
          Restore defaults
        </button>
        <span role="status" aria-live="polite" className="ml-auto text-small text-ink-600">
          {state === "saving" ? "Saving…" : state === "saved" ? "Saved" : state === "error" ? "Could not save. Try again." : ""}
        </span>
      </div>
    </section>
  );
}
