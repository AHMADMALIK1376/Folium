"use client";

import type { Editor } from "@tiptap/react";
import { CheckIcon, MoreHorizontalIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { parseFontSize } from "@/lib/editor/fontSize";
import {
  DEFAULT_STYLES,
  STYLE_COLOURS as COLOURS,
  declarations,
  describeStyle,
  headingsNumbered,
  orderedStyleIds,
  resolveStyle,
  styleAtSelection,
  type FontWeight,
  type StyleDef,
  type Styles,
} from "@/lib/editor/styles";
import { cn } from "@/lib/utils";

/** The text of the toolbar's style box: the style at the caret, with "+" when
 *  the paragraph has formatting of its own on top. */
export function styleBoxText(styles: Styles, id: string | null, own: boolean): string {
  if (id === "mixed") return "Several styles";
  if (!id) return "Normal";
  const name = styles[id]?.name ?? DEFAULT_STYLES[id]?.name ?? "Normal";
  return own ? `${name} +` : name;
}

/** A sample of a style, drawn by the document's own stylesheet: the menu shows
 *  exactly what the page will. */
function Preview({ id, name }: { id: string; name: string }) {
  const heading = /^heading([1-3])$/.exec(id);
  const Tag = heading ? (`h${heading[1]}` as "h1") : "p";
  return (
    <span aria-hidden className="folium-prose folium-style-preview block min-w-0">
      <Tag data-style={heading || id === "normal" ? undefined : id}>{name}</Tag>
    </span>
  );
}

/**
 * The styles in this document, each drawn in its own look, inside the
 * toolbar's Paragraph style group. Choosing one applies it; ⋯ beside the one
 * at the caret offers Modify, Update to match selection and Reset.
 */
export function StyleMenu({
  editor,
  styles,
  usage,
  onChangeStyles,
  onModify,
}: {
  editor: Editor;
  styles: Styles;
  /** How many paragraphs use each style. */
  usage: Record<string, number>;
  onChangeStyles: (next: Styles, message: string) => void;
  /** Opens the Modify style dialog for `id`, or for a new style. */
  onModify: (id: string | null) => void;
}) {
  const current = styleAtSelection(editor.state);
  const [options, setOptions] = useState<string | null>(null);
  const numberedOn = headingsNumbered(styles);

  const matchSelection = (id: string) => {
    const attrs = editor.getAttributes("textStyle");
    const patch: Partial<StyleDef> = {};
    if (attrs.fontFamily) patch.font_family = attrs.fontFamily as string;
    const size = parseFontSize(attrs.fontSize as string | undefined);
    if (size) patch.font_size = size;
    if (attrs.color && /^#[0-9a-f]{6}$/i.test(attrs.color as string)) patch.color = attrs.color as string;
    if (editor.isActive("bold")) patch.font_weight = 700;
    if (editor.isActive("italic")) patch.italic = true;
    onChangeStyles({ ...styles, [id]: { ...styles[id], ...patch } }, `${styles[id].name} updated to match`);
  };

  return (
    <div role="group" aria-label="Styles" className="grid w-80 gap-0.5">
      <p className="px-2.5 pt-1 pb-1.5 text-micro font-bold tracking-wide text-ink-600">STYLES IN THIS DOCUMENT</p>
      {orderedStyleIds(styles).map((id) => {
        const style = styles[id];
        const meta = describeStyle(resolveStyle(styles, id));
        const on = current === id;
        return (
          <div key={id} className="grid">
            <div className={cn("flex items-center gap-1 rounded-md", on && "bg-carmine-50")}>
              <button
                type="button"
                aria-label={style.name}
                aria-pressed={on}
                onClick={() => editor.chain().focus().applyStyle(id).run()}
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
              >
                <span className="flex w-3.5 shrink-0 text-carmine-500">{on && <CheckIcon className="size-3.5" />}</span>
                <span className="grid min-w-0 gap-0.5">
                  <Preview id={id} name={style.name} />
                  {meta && <span className="text-micro text-ink-600">{meta}</span>}
                </span>
              </button>
              <button
                type="button"
                data-keep-open
                aria-label={`${style.name} options`}
                aria-expanded={options === id}
                onClick={() => setOptions(options === id ? null : id)}
                className="mr-1 flex size-7 shrink-0 items-center justify-center rounded-md text-ink-600 hover:bg-paper focus-visible:outline-2 focus-visible:outline-carmine-500"
              >
                <MoreHorizontalIcon className="size-4" aria-hidden />
              </button>
            </div>
            {options === id && (
              <div role="group" aria-label={`${style.name} options`} className="ml-8 grid gap-0.5 py-1">
                <button type="button" className="rounded-md px-2.5 py-1.5 text-left text-small hover:bg-carmine-50" onClick={() => onModify(id)}>
                  Modify style…
                </button>
                <button type="button" className="rounded-md px-2.5 py-1.5 text-left text-small hover:bg-carmine-50" onClick={() => matchSelection(id)}>
                  Update to match selection
                </button>
                {id in DEFAULT_STYLES && (
                  <button
                    type="button"
                    className="rounded-md px-2.5 py-1.5 text-left text-small hover:bg-carmine-50"
                    onClick={() => onChangeStyles({ ...styles, [id]: DEFAULT_STYLES[id] }, `${style.name} reset`)}
                  >
                    Reset to default
                  </button>
                )}
                <p className="px-2.5 text-micro text-ink-600">
                  Used by {usage[id] ?? 0} paragraph{(usage[id] ?? 0) === 1 ? "" : "s"}
                </p>
              </div>
            )}
          </div>
        );
      })}
      <span aria-hidden className="my-1 h-px bg-line" />
      {/* Heading numbering is part of the heading styles: on, every built-in
          heading draws its outline number, and the outline and contents list
          show the same numbers. */}
      <button
        type="button"
        role="switch"
        data-keep-open
        aria-checked={numberedOn}
        onClick={() => {
          const next = { ...styles };
          for (const id of ["heading1", "heading2", "heading3"]) {
            const { numbered: _was, ...rest } = next[id] ?? DEFAULT_STYLES[id];
            next[id] = numberedOn ? rest : { ...rest, numbered: true };
          }
          onChangeStyles(next, numberedOn ? "Heading numbers off" : "Headings numbered 1 / 1.1 / 1.1.1");
        }}
        className="flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-small hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
      >
        <span
          aria-hidden
          className={cn(
            "relative h-4 w-7 shrink-0 rounded-full border transition-colors",
            numberedOn ? "border-carmine-500 bg-carmine-500" : "border-line bg-paper",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 size-2.5 rounded-full transition-all",
              numberedOn ? "left-3.5 bg-paper" : "left-0.5 bg-ink-600",
            )}
          />
        </span>
        <span className="flex-1">Number headings</span>
        <span className="text-micro text-ink-600 tabular-nums">1 / 1.1 / 1.1.1</span>
      </button>
      <span aria-hidden className="my-1 h-px bg-line" />
      <button
        type="button"
        className="rounded-md px-2.5 py-1.5 text-left text-small hover:bg-carmine-50 focus-visible:outline-2 focus-visible:outline-carmine-500"
        onClick={() => onModify(null)}
      >
        New style from selection…
      </button>
    </div>
  );
}

// ------------------------------------------------------------ Modify style

const FONTS: [string, string][] = [
  ["", "Inherit"],
  ["Inter, system-ui, sans-serif", "Inter"],
  ["Georgia, 'Times New Roman', serif", "Serif"],
  ["ui-monospace, 'Cascadia Code', monospace", "Mono"],
];

const WEIGHTS: [FontWeight, string][] = [
  [400, "Regular"],
  [500, "Medium"],
  [600, "Semibold"],
  [700, "Bold"],
  [800, "Extra bold"],
];



function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="grid gap-1 text-micro text-ink-600">
      {label}
      {children}
    </label>
  );
}

const INPUT =
  "h-8 w-full rounded-md border border-line bg-paper px-2 text-small text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none";

const num = (raw: string) => (raw.trim() === "" ? undefined : Number(raw));

/** The Modify style dialog: everything a style sets, a live preview, and how
 *  many paragraphs will change. Also used for a new style from the selection. */
export function StyleDialog({
  open,
  onOpenChange,
  styles,
  id,
  draft,
  usage,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  styles: Styles;
  /** The style being changed, or null for a new one. */
  id: string | null;
  /** Where a new style starts: the formatting at the selection. */
  draft: StyleDef;
  usage: number;
  onSave: (id: string | null, style: StyleDef) => void;
}) {
  const [style, setStyle] = useState<StyleDef>(id ? styles[id] : draft);
  useEffect(() => {
    if (open) setStyle(id ? styles[id] : draft);
    // Reset when the dialog opens, not whenever the styles change under it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, id]);
  const set = (patch: Partial<StyleDef>) => setStyle((s) => ({ ...s, ...patch }));
  const preview = resolveStyle({ ...styles, __preview: style }, "__preview") ?? style;
  const previewCss = Object.fromEntries(
    declarations(preview).map((d) => {
      const [k, ...v] = d.split(":");
      return [k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), v.join(":").trim()];
    }),
  );
  const nameTaken = !id && Object.values(styles).some((s) => s.name.toLowerCase() === style.name.trim().toLowerCase());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{id ? "Modify style" : "New style"}</DialogTitle>
          <DialogDescription>
            {id
              ? `Used by ${usage} paragraph${usage === 1 ? "" : "s"}. Every one of them changes; Ctrl+Z undoes it in one step.`
              : "Starts from the formatting at the selection, and is applied to it."}
          </DialogDescription>
        </DialogHeader>

        <form
          id="style-form"
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!style.name.trim() || nameTaken) return;
            onSave(id, { ...style, name: style.name.trim() });
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name">
              <input className={INPUT} value={style.name} onChange={(e) => set({ name: e.target.value })} required maxLength={60} />
            </Field>
            <Field label="Based on">
              <select
                className={INPUT}
                value={style.based_on ?? ""}
                onChange={(e) => set({ based_on: e.target.value || undefined })}
              >
                <option value="">Nothing</option>
                {orderedStyleIds(styles)
                  .filter((s) => s !== id)
                  .map((s) => (
                    <option key={s} value={s}>
                      {styles[s].name}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          {nameTaken && (
            <p role="alert" className="text-small text-carmine-700">
              A style with that name already exists.
            </p>
          )}

          <fieldset className="grid gap-3">
            <legend className="mb-2 text-micro font-bold tracking-wide text-ink-600">TEXT</legend>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Font">
                <select className={INPUT} value={style.font_family ?? ""} onChange={(e) => set({ font_family: e.target.value || undefined })}>
                  {FONTS.map(([v, l]) => (
                    <option key={l} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Size (pt)">
                <input
                  className={INPUT}
                  type="number"
                  min={6}
                  max={96}
                  value={style.font_size ?? ""}
                  onChange={(e) => set({ font_size: num(e.target.value) })}
                />
              </Field>
              <Field label="Weight">
                <select
                  className={INPUT}
                  value={style.font_weight ?? ""}
                  onChange={(e) => set({ font_weight: (num(e.target.value) as FontWeight | undefined) ?? undefined })}
                >
                  <option value="">Inherit</option>
                  {WEIGHTS.map(([v, l]) => (
                    <option key={v} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid grid-cols-3 items-end gap-3">
              <Field label="Colour">
                <select className={INPUT} value={style.color ?? ""} onChange={(e) => set({ color: e.target.value || undefined })}>
                  {COLOURS.map(([v, l]) => (
                    <option key={l} value={v}>
                      {l}
                    </option>
                  ))}
                </select>
              </Field>
              <label className="flex h-8 items-center gap-2 text-small">
                <input type="checkbox" className="size-3.5 accent-carmine-500" checked={!!style.italic} onChange={(e) => set({ italic: e.target.checked || undefined })} />
                Italic
              </label>
              <label className="flex h-8 items-center gap-2 text-small">
                <input
                  type="checkbox"
                  className="size-3.5 accent-carmine-500"
                  checked={!!style.underline}
                  onChange={(e) => set({ underline: e.target.checked || undefined })}
                />
                Underline
              </label>
            </div>
          </fieldset>

          <fieldset className="grid gap-3">
            <legend className="mb-2 text-micro font-bold tracking-wide text-ink-600">PARAGRAPH</legend>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Space before (pt)">
                <input className={INPUT} type="number" min={0} max={96} value={style.space_before ?? ""} onChange={(e) => set({ space_before: num(e.target.value) })} />
              </Field>
              <Field label="Space after (pt)">
                <input className={INPUT} type="number" min={0} max={96} value={style.space_after ?? ""} onChange={(e) => set({ space_after: num(e.target.value) })} />
              </Field>
              <Field label="Line spacing">
                <select className={INPUT} value={style.line_height ?? ""} onChange={(e) => set({ line_height: num(e.target.value) })}>
                  <option value="">Inherit</option>
                  {[1, 1.15, 1.3, 1.5, 2].map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="flex gap-5">
              <label className="flex items-center gap-2 text-small">
                <input type="checkbox" className="size-3.5 accent-carmine-500" checked={!!style.keep_with_next} onChange={(e) => set({ keep_with_next: e.target.checked || undefined })} />
                Keep with next
              </label>
              <label className="flex items-center gap-2 text-small">
                <input
                  type="checkbox"
                  className="size-3.5 accent-carmine-500"
                  checked={!!style.page_break_before}
                  onChange={(e) => set({ page_break_before: e.target.checked || undefined })}
                />
                Page break before
              </label>
            </div>
          </fieldset>

          <div className="grid gap-1.5">
            <span className="text-micro text-ink-600">Preview</span>
            <div data-testid="style-preview" className="rounded-md border border-line bg-page px-4 py-3 text-page-ink" style={previewCss}>
              {style.name || "Untitled style"}: the quick brown fox jumps over the lazy dog.
            </div>
          </div>
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="style-form" disabled={!style.name.trim() || nameTaken}>
            Save style
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
