"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { slotText, type HeaderFooter, type Slots } from "@/lib/editor/headerFooter";
import {
  MARGIN_PRESETS,
  MAX_MARGIN_IN,
  MIN_MARGIN_IN,
  PAGE_DIMENSIONS,
  PAGE_SIZE_LABELS,
  pageDimensions,
  parseMargin,
  presetNameFor,
  type Margins,
  type PageSetup,
  type PageSize,
} from "@/lib/editor/pageSetup";
import { describeSection, type Section, type SectionSetup } from "@/lib/editor/sections";
import { cn } from "@/lib/utils";

const EDGES: { key: keyof Margins; label: string }[] = [
  { key: "top", label: "Top" },
  { key: "bottom", label: "Bottom" },
  { key: "left", label: "Left" },
  { key: "right", label: "Right" },
];

/** The least room a page may leave for text, in inches. */
const MIN_TEXT_IN = 1;

/** Why a set of margins cannot be used on this paper, or null if it can. */
export function marginProblem(setup: SectionSetup, margins: Margins): string | null {
  const { width, height } = pageDimensions(setup as PageSetup);
  if (width - margins.left - margins.right < MIN_TEXT_IN) {
    return "Left and right together leave no room for text. Try smaller side margins.";
  }
  if (height - margins.top - margins.bottom < MIN_TEXT_IN) {
    return "Top and bottom together leave no room for text. Try smaller top and bottom margins.";
  }
  return null;
}

/** A small drawing of a page with its margins, at the proportions given:
 *  "Moderate" and "Office 2003 Default" are four numbers apart, and the
 *  picture is the only thing in the row that says which is wider. */
function MarginPreview({ margins }: { margins: Margins }) {
  const inset = (value: number) => `${Math.min(40, (value / 3) * 40)}%`;
  return (
    <span aria-hidden className="relative block h-6.5 w-5 shrink-0 border border-ink-400 bg-page">
      <span
        className="absolute border border-dashed border-ink-400"
        style={{ top: inset(margins.top), bottom: inset(margins.bottom), left: inset(margins.left), right: inset(margins.right) }}
      />
    </span>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3 border-t border-line px-4 py-3.5">
      <h3 className="text-micro font-bold tracking-wide text-ink-600 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex w-fit gap-0.5 rounded-[7px] border border-line bg-neutral-100 p-0.5">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "h-7 rounded-[5px] px-3 text-small focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
            value === v ? "bg-paper font-semibold text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900",
          )}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

const describeSlots = (slots: Slots) =>
  (["left", "center", "right"] as const)
    .map((s) => slotText(slots[s], "#", "#"))
    .filter(Boolean)
    .join(" · ") || "None";

/**
 * E10: page size, orientation, margins, headers and footers, and sections in
 * one place, in the right-hand panel. Every change here is one step of the
 * document's undo history.
 */
export function LayoutPanel({
  sections,
  caretSection,
  pageRanges,
  headerFooter,
  onChangeSection,
  onChangeHeaderFooter,
  onEditHeaderFooter,
  onGoToSection,
  onInsertSectionBreak,
  onRemoveSectionBreak,
}: {
  sections: Section[];
  /** The section the caret is in: the panel follows it. */
  caretSection: number;
  /** "Pages 1–4" for each section, in page view; empty otherwise. */
  pageRanges: string[];
  headerFooter: HeaderFooter;
  onChangeSection: (index: number, setup: SectionSetup) => void;
  onChangeHeaderFooter: (next: HeaderFooter) => void;
  onEditHeaderFooter: (kind: "header" | "footer") => void;
  onGoToSection: (index: number) => void;
  onInsertSectionBreak: () => void;
  onRemoveSectionBreak: (index: number) => void;
}) {
  const [scope, setScope] = useState(caretSection);
  useEffect(() => setScope(caretSection), [caretSection]);
  const index = Math.min(scope, sections.length - 1);
  const setup = sections[index].setup;
  const many = sections.length > 1;
  const preset = presetNameFor(setup.margins);
  const change = (patch: Partial<SectionSetup>) => onChangeSection(index, { ...setup, ...patch });

  const [draft, setDraft] = useState<Partial<Record<keyof Margins, string>>>({});
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    setDraft({});
    setProblem(null);
  }, [index]);

  const commitMargin = (edge: keyof Margins, raw: string) => {
    const parsed = parseMargin(raw);
    if (parsed === null) {
      setProblem(`Margins are between ${MIN_MARGIN_IN} and ${MAX_MARGIN_IN} inches.`);
      return;
    }
    const margins = { ...setup.margins, [edge]: parsed };
    const why = marginProblem(setup, margins);
    setProblem(why);
    if (why) return;
    setDraft((d) => {
      const next = { ...d };
      delete next[edge];
      return next;
    });
    if (parsed !== setup.margins[edge]) change({ margins });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-4 pb-3">
        {many ? (
          <label className="flex items-center gap-2 text-small text-ink-600">
            Applies to
            <select
              aria-label="Applies to"
              value={index}
              onChange={(event) => setScope(Number(event.target.value))}
              className="h-7 rounded-md border border-line bg-paper px-1.5 text-small text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none"
            >
              {sections.map((s, i) => (
                <option key={i} value={i}>
                  Section {i + 1} of {sections.length} · {describeSection(s.setup)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <span className="text-small text-ink-600">Applies to the whole document</span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <Group title="Paper">
          <label className="grid gap-1.5 text-micro text-ink-600">
            Size
            <select
              aria-label="Page size"
              value={setup.size}
              onChange={(event) => change({ size: event.target.value as PageSize })}
              className="h-8 rounded-md border border-line bg-paper px-2 text-small text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none"
            >
              {(Object.keys(PAGE_SIZE_LABELS) as PageSize[]).map((size) => (
                <option key={size} value={size}>
                  {PAGE_SIZE_LABELS[size]} · {PAGE_DIMENSIONS[size].width} × {PAGE_DIMENSIONS[size].height} in
                </option>
              ))}
            </select>
          </label>
          <div className="grid gap-1.5">
            <span className="text-micro text-ink-600">Orientation</span>
            <Segmented
              label="Orientation"
              value={setup.orientation}
              options={[
                ["portrait", "Portrait"],
                ["landscape", "Landscape"],
              ]}
              onChange={(orientation) => change({ orientation })}
            />
          </div>
        </Group>

        <Group title="Margins">
          <div role="group" aria-label="Margin presets" className="grid gap-1.5">
            {MARGIN_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                aria-pressed={preset === p.name}
                onClick={() => {
                  setProblem(null);
                  setDraft({});
                  change({ margins: { ...p.margins } });
                }}
                className={cn(
                  "flex items-center gap-2.5 rounded-md border px-2.5 py-1.5 text-left text-small focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
                  preset === p.name ? "border-carmine-500 bg-carmine-50" : "border-line bg-paper hover:bg-neutral-100",
                )}
              >
                <MarginPreview margins={p.margins} />
                <span className="flex-1">{p.name}</span>
                <span className="text-micro text-ink-600">
                  {p.margins.top}″ · {p.margins.left}″
                </span>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {EDGES.map((edge) => (
              <label key={edge.key} className="grid gap-1 text-micro text-ink-600">
                {edge.label}
                <input
                  type="number"
                  aria-label={`${edge.label} margin`}
                  min={MIN_MARGIN_IN}
                  max={MAX_MARGIN_IN}
                  step={0.25}
                  value={draft[edge.key] ?? String(setup.margins[edge.key])}
                  aria-invalid={problem != null && draft[edge.key] != null}
                  onChange={(event) => setDraft((d) => ({ ...d, [edge.key]: event.target.value }))}
                  onBlur={(event) => commitMargin(edge.key, event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  className="h-8 w-full min-w-0 rounded-md border border-line bg-paper px-2 text-small text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none aria-[invalid=true]:border-carmine-500"
                />
              </label>
            ))}
          </div>
          {problem ? (
            <p role="alert" className="text-small text-carmine-700">
              {problem}
            </p>
          ) : (
            <p className="text-micro text-ink-600">
              {preset ?? "Custom"} · {many ? `applies to section ${index + 1} only` : "applies to the whole document"}
            </p>
          )}
        </Group>

        <Group title="Header & footer">
          <label className="inline-flex items-center gap-2 text-small">
            <input
              type="checkbox"
              checked={headerFooter.different_first}
              onChange={(event) => onChangeHeaderFooter({ ...headerFooter, different_first: event.target.checked })}
              className="size-3.5 accent-carmine-500"
            />
            Different first page
          </label>
          <label className="inline-flex items-center gap-2 text-small">
            <input
              type="checkbox"
              checked={headerFooter.different_odd_even}
              onChange={(event) => onChangeHeaderFooter({ ...headerFooter, different_odd_even: event.target.checked })}
              className="size-3.5 accent-carmine-500"
            />
            Different odd &amp; even pages
          </label>
          <dl className="grid gap-1 rounded-md bg-neutral-100 p-2.5 text-micro text-ink-600">
            <div className="flex justify-between gap-3">
              <dt>Header</dt>
              <dd className="truncate">{describeSlots(headerFooter.header)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Footer</dt>
              <dd className="truncate">{describeSlots(headerFooter.footer)}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => onEditHeaderFooter("header")}>
              Edit header
            </Button>
            <Button variant="outline" size="sm" onClick={() => onEditHeaderFooter("footer")}>
              Edit footer
            </Button>
          </div>
          {many && <p className="text-micro text-ink-600">Shared by every section.</p>}
        </Group>

        <Group title="Sections">
          {many ? (
            <ol className="grid gap-1.5">
              {sections.map((s, i) => (
                <li key={i}>
                  <button
                    type="button"
                    aria-current={i === caretSection ? "true" : undefined}
                    onClick={() => onGoToSection(i)}
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
                      i === caretSection ? "border-carmine-500 bg-carmine-50" : "border-line bg-paper hover:bg-neutral-100",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-5.5 items-center justify-center rounded-sm text-micro font-bold",
                        i === caretSection ? "bg-carmine-500 text-on-carmine" : "bg-neutral-100 text-ink-900",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="grid">
                      <span className="text-small font-semibold text-ink-900">{describeSection(s.setup)}</span>
                      <span className="text-micro text-ink-600">
                        {[pageRanges[i], i === caretSection ? "you are here" : null].filter(Boolean).join(" · ") || " "}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-small text-ink-600">
              The whole document is one section. Insert a section break where a part needs other paper or
              margins, such as a landscape table.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onInsertSectionBreak}>
              Insert section break
            </Button>
            {many && caretSection > 0 && (
              <Button variant="outline" size="sm" onClick={() => onRemoveSectionBreak(caretSection)}>
                Remove this break
              </Button>
            )}
          </div>
        </Group>
      </div>

      <p className="flex items-center justify-between border-t border-line px-4 py-2.5 text-micro text-ink-600">
        Each change is one undo step
        <kbd className="rounded-sm border border-line px-1 font-semibold">Ctrl Z</kbd>
      </p>
    </div>
  );
}
