"use client";

import { useEffect, useRef, useState } from "react";

import { ComponentGallery } from "@/components/design/ComponentGallery";
import { Logo } from "@/components/Logo";
import { COLOUR_TOKENS, type TokenGroup } from "@/lib/design/tokens";

const GROUPS: TokenGroup[] = ["Brand", "AI", "Ink and surfaces", "States"];

const TYPE = [
  ["text-display", "Write without the fight"],
  ["text-title", "Share “Q4 Proposal”"],
  ["text-heading", "Review · 12 suggestions"],
  ["text-body", "Images stay where you pin them."],
  ["text-small", "Edited 2 minutes ago by Dana"],
  ["text-micro", "SUGGESTING · CTRL+K"],
] as const;

const RADII = ["rounded-sm", "rounded-md", "rounded-lg", "rounded-pill"] as const;
const SPACES = [1, 2, 3, 4, 5, 6, 8, 12] as const;

function toHex(rgb: string): string {
  const parts = rgb.match(/\d+(\.\d+)?/g)?.slice(0, 3).map(Number);
  if (!parts || parts.length < 3) return rgb;
  return "#" + parts.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
}

/** One theme's colour swatches; values are read from the CSS so the page shows what ships. */
function Swatches({ theme }: { theme: "light" | "dark" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!ref.current) return;
    // Read each swatch's painted colour: it resolves aliases (danger → carmine-700)
    // and the theme, which the raw custom property would not.
    const swatches = ref.current.querySelectorAll<HTMLElement>("[data-token]");
    setValues(Object.fromEntries([...swatches].map((el) => [el.dataset.token!, toHex(getComputedStyle(el).backgroundColor)])));
  }, []);

  return (
    <div ref={ref} className={`${theme === "dark" ? "dark " : ""}rounded-lg border border-line bg-canvas p-4 text-ink-900`}>
      <h2 className="mb-3 text-heading">{theme === "dark" ? "Dark" : "Light"}</h2>
      {GROUPS.map((group) => (
        <section key={group} className="mb-4">
          <h3 className="mb-2 text-micro uppercase text-ink-600">{group}</h3>
          <ul className="grid gap-1.5">
            {COLOUR_TOKENS.filter((t) => t.group === group).map((t) => (
              <li key={t.name} className="flex items-center gap-3">
                <span
                  className="size-8 shrink-0 rounded-md border border-line"
                  // --fo-*, not --color-*: Tailwind only emits the --color-* variables a class uses.
                  style={{ background: `var(--fo-${t.name})` }}
                  data-token={t.name}
                  aria-hidden
                />
                <span className="min-w-0">
                  <code className="text-small font-semibold">{t.name}</code>{" "}
                  <span className="text-small text-ink-600">{values[t.name]}</span>
                  <span className="block truncate text-small text-ink-600">{t.usage}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="flex flex-wrap gap-2">
        <span className="rounded-md bg-carmine-500 px-3 py-1.5 text-body font-semibold text-on-carmine">Share</span>
        <span className="rounded-md bg-mint-700 px-3 py-1.5 text-body font-semibold text-on-mint">✦ Ask Claude</span>
        <span className="rounded-pill bg-carmine-100 px-2 py-0.5 text-micro text-carmine-700">Suggesting ✕</span>
        <span className="rounded-pill bg-mint-100 px-2 py-0.5 text-micro text-mint-700">✦ AI</span>
      </div>
      <div className="mt-4 bg-page p-4 text-page-ink shadow-page">
        A page stays white. <ins className="text-suggest-add underline">Inserted</ins>{" "}
        <del className="text-suggest-del">deleted</del>.
      </div>
    </div>
  );
}

export function TokenSheet() {
  return (
    <main className="mx-auto max-w-6xl space-y-8 p-6">
      <header className="flex items-center justify-between">
        <Logo size="md" />
        <p className="text-small text-ink-600">
          Design tokens and components · from the Folium design system (Frontend Specification v1.1 §2)
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-title">Components</h2>
        <ComponentGallery />
        <div className="dark rounded-lg bg-canvas p-4 text-ink-900">
          <h3 className="mb-3 text-heading text-ink-900">Components · dark</h3>
          <ComponentGallery />
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <Swatches theme="light" />
        <Swatches theme="dark" />
      </div>

      <section className="rounded-lg border border-line bg-paper p-4">
        <h2 className="mb-3 text-heading">Type</h2>
        <ul className="space-y-2">
          {TYPE.map(([cls, sample]) => (
            <li key={cls} className="flex items-baseline gap-4">
              <code className="w-28 shrink-0 text-small text-ink-600">{cls}</code>
              <span className={cls}>{sample}</span>
            </li>
          ))}
          <li className="flex items-baseline gap-4">
            <code className="w-28 shrink-0 text-small text-ink-600">font-serif</code>
            <span className="font-serif text-[14.67px]">Document body, 11 pt.</span>
          </li>
        </ul>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-line bg-paper p-4">
          <h2 className="mb-3 text-heading">Corners</h2>
          <div className="flex flex-wrap gap-3">
            {RADII.map((r) => (
              <div key={r} className="text-center">
                <div className={`size-14 border border-carmine-500 bg-carmine-50 ${r}`} />
                <code className="text-small text-ink-600">{r}</code>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-line bg-paper p-4">
          <h2 className="mb-3 text-heading">Space (4 px grid)</h2>
          <ul className="space-y-1">
            {SPACES.map((s) => (
              <li key={s} className="flex items-center gap-3">
                <code className="w-10 text-small text-ink-600">{s * 4}px</code>
                <span className="h-3 bg-carmine-500" style={{ width: s * 4 }} />
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border border-line bg-canvas p-4">
          <h2 className="mb-3 text-heading">Shadows</h2>
          <div className="flex gap-4">
            <div className="h-16 w-20 bg-page shadow-page" />
            <div className="h-16 w-20 rounded-md bg-paper shadow-pop" />
          </div>
          <p className="mt-2 text-small text-ink-600">shadow-page · shadow-pop</p>
        </div>
      </section>
    </main>
  );
}
