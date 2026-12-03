"use client";

import { Mark, Node, type JSONContent } from "@tiptap/core";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { ChevronDownIcon } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/tooltip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  applyPageNumbers,
  formatPageNumber,
  SLOTS,
  slotsHtml,
  variantLabel,
  variantsFor,
  type HeaderFooter,
  type InlineItem,
  type NumberFormat,
  type PageNumberOptions,
  type SlotName,
} from "@/lib/editor/headerFooter";
import { edgeOffset, pageCount } from "@/lib/editor/pagination";
import { cn } from "@/lib/utils";

/** Which header or footer is open for editing: the one on `page`. */
export type HeaderFooterTarget = { kind: "header" | "footer"; page: number };

// ------------------------------------------------------------ the little editor

/** A header's place holds one line: text, bold, italic, and two fields. A
 *  schema of its own rather than the document's, so nothing else can be typed
 *  or pasted into it. */
const HfDoc = Node.create({
  name: "doc",
  topNode: true,
  content: "paragraph",
  addKeyboardShortcuts() {
    // One line. Enter would make a second paragraph the stored shape cannot hold.
    return { Enter: () => true, "Shift-Enter": () => true };
  },
});

const HfParagraph = Node.create({
  name: "paragraph",
  content: "inline*",
  parseHTML: () => [{ tag: "p" }],
  renderHTML: () => ["p", 0],
});

const HfText = Node.create({ name: "text", group: "inline" });

function simpleMark(name: "bold" | "italic", tag: string, key: string) {
  return Mark.create({
    name,
    parseHTML: () => [{ tag }],
    renderHTML: () => [tag, 0],
    addKeyboardShortcuts() {
      return { [key]: () => this.editor.commands.toggleMark(name) };
    },
  });
}

/** A page field: shows a sample number while editing, shaded so it reads as a
 *  field rather than typed text. */
function field(name: "pageNumber" | "pageCount", label: string) {
  return Node.create<{ sample: string }>({
    name,
    group: "inline",
    inline: true,
    atom: true,
    addOptions: () => ({ sample: "1" }),
    parseHTML: () => [{ tag: `span[data-field="${name}"]` }],
    renderHTML() {
      return [
        "span",
        { "data-field": name, class: "folium-hf-field", title: label, "aria-label": label },
        this.options.sample,
      ];
    },
  });
}

const PageNumberField = field("pageNumber", "Page number");
const PageCountField = field("pageCount", "Number of pages");

function toDoc(items: InlineItem[]): JSONContent {
  return {
    type: "doc",
    content: [{ type: "paragraph", content: items.length ? (items as JSONContent[]) : undefined }],
  };
}

function fromDoc(doc: JSONContent): InlineItem[] {
  const out: InlineItem[] = [];
  for (const node of doc.content?.[0]?.content ?? []) {
    if (node.type === "pageNumber" || node.type === "pageCount") out.push({ type: node.type });
    else if (node.type === "text" && node.text) {
      const marks = (node.marks ?? [])
        .map((m) => m.type)
        .filter((t): t is "bold" | "italic" => t === "bold" || t === "italic")
        .map((type) => ({ type }));
      out.push(marks.length ? { type: "text", text: node.text, marks } : { type: "text", text: node.text });
    }
  }
  return out;
}

const SLOT_NAMES: Record<SlotName, string> = { left: "left", center: "centre", right: "right" };

function SlotEditor({
  value,
  onChange,
  onFocus,
  label,
  align,
  page,
  pages,
  autoFocus,
}: {
  value: InlineItem[];
  onChange: (items: InlineItem[]) => void;
  onFocus: (editor: Editor) => void;
  label: string;
  align: SlotName;
  page: string;
  pages: string;
  autoFocus: boolean;
}) {
  const latest = useRef(onChange);
  latest.current = onChange;
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      HfDoc,
      HfParagraph,
      HfText,
      simpleMark("bold", "strong", "Mod-b"),
      simpleMark("italic", "em", "Mod-i"),
      PageNumberField.configure({ sample: page }),
      PageCountField.configure({ sample: pages }),
    ],
    content: toDoc(value),
    autofocus: autoFocus ? "end" : false,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": label,
        class: cn("folium-hf-slot min-h-4 outline-none", `text-${align}`),
      },
    },
    onUpdate: ({ editor }) => latest.current(fromDoc(editor.getJSON())),
    onFocus: ({ editor }) => onFocus(editor),
  });

  return <EditorContent editor={editor} className={cn("min-w-0 flex-1", `text-${align}`)} />;
}

// ------------------------------------------------------------ in place on the page

/** The open header or footer, drawn over the one on the page: three places to
 *  type in, a dashed outline, and a tab naming which header it is. */
export function HeaderFooterOverlay({
  target,
  hf,
  onChange,
  onFocusSlot,
  onClose,
  container,
}: {
  target: HeaderFooterTarget;
  hf: HeaderFooter;
  onChange: (next: HeaderFooter) => void;
  onFocusSlot: (editor: Editor) => void;
  onClose: () => void;
  container: RefObject<HTMLElement | null>;
}) {
  const variant = variantsFor(hf, target.page)[target.kind];
  const [box, setBox] = useState<{ left: number; top: number; width: number } | null>(null);

  const place = useCallback(() => {
    const root = container.current;
    const el = root?.querySelector<HTMLElement>(
      `.folium-hf-${target.kind}[data-hf-page="${target.page}"]`,
    );
    // Keep the last place if the header is being redrawn this moment: closing
    // the editor under the caret would lose what is being typed.
    if (!root || !el) return;
    const outer = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    setBox({ left: r.left - outer.left, top: r.top - outer.top, width: r.width });
  }, [container, target.kind, target.page]);

  useLayoutEffect(() => {
    place();
    // The pages settle a frame after anything changes.
    const frame = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
    };
  }, [place, hf]);

  // Each page's own numbers, as samples in the fields.
  const page = formatPageNumber(hf.numbering.start + target.page - 1, hf.numbering.format);
  const slots = hf[variant];

  if (!box) return null;
  return (
    <div
      data-testid="header-footer-editor"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
      className="absolute z-20 rounded-sm border-[1.5px] border-dashed border-carmine-500 bg-page px-3.5 py-2"
      style={{ left: box.left - 14, top: box.top - 9, width: box.width + 28 }}
    >
      <span
        className={cn(
          "absolute left-2.5 rounded-sm bg-carmine-500 px-1.5 py-px text-micro font-bold text-on-carmine",
          target.kind === "header" ? "-top-3" : "-bottom-3",
        )}
      >
        {variantLabel(hf, variant)}
      </span>
      <div className="folium-hf-edit flex gap-4">
        {SLOTS.map((slot, i) => (
          <SlotEditor
            // Remounted when a different header opens, so it starts from its content.
            key={`${variant}-${slot}`}
            value={slots[slot]}
            onChange={(items) => onChange({ ...hf, [variant]: { ...hf[variant], [slot]: items } })}
            onFocus={onFocusSlot}
            label={`${variantLabel(hf, variant)}, ${SLOT_NAMES[slot]}`}
            align={slot}
            page={page}
            pages={String(Math.max(target.page, 1))}
            autoFocus={i === 0}
          />
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ the bar

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-1.5 text-small text-ink-900">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 accent-carmine-500"
      />
      {label}
    </label>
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
    <div className="grid gap-1.5">
      <span className="text-micro text-ink-600">{label}</span>
      <div role="group" aria-label={label} className="inline-flex w-fit gap-0.5 rounded-[7px] border border-line bg-neutral-100 p-0.5">
        {options.map(([v, text]) => (
          <button
            key={v}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className={cn(
              "h-6.5 rounded-[5px] px-2.5 text-small focus-visible:ring-2 focus-visible:ring-carmine-500 focus-visible:outline-none",
              value === v ? "bg-paper font-semibold text-ink-900 shadow-sm" : "text-ink-600 hover:text-ink-900",
            )}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

function PageNumberOptionsForm({
  hf,
  onInsert,
}: {
  hf: HeaderFooter;
  onInsert: (options: PageNumberOptions) => void;
}) {
  const [options, setOptions] = useState<PageNumberOptions>({
    position: "bottom",
    alignment: "center",
    format: hf.numbering.format,
    start: hf.numbering.start,
    showOnFirstPage: !hf.different_first,
  });
  const set = (patch: Partial<PageNumberOptions>) => setOptions((o) => ({ ...o, ...patch }));

  return (
    <form
      aria-label="Page numbers"
      className="grid w-72 gap-3.5 p-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        onInsert(options);
      }}
    >
      <p className="text-body font-semibold">Page numbers</p>
      <Segmented
        label="Position"
        value={options.position}
        options={[
          ["top", "Top"],
          ["bottom", "Bottom"],
        ]}
        onChange={(position) => set({ position })}
      />
      <Segmented
        label="Alignment"
        value={options.alignment}
        options={[
          ["left", "Left"],
          ["center", "Centre"],
          ["right", "Right"],
          ["outside", "Outside"],
        ]}
        onChange={(alignment) => set({ alignment })}
      />
      <Segmented<NumberFormat>
        label="Format"
        value={options.format}
        options={[
          ["decimal", "1, 2, 3"],
          ["lower-roman", "i, ii, iii"],
          ["upper-alpha", "A, B, C"],
        ]}
        onChange={(format) => set({ format })}
      />
      <label className="grid gap-1.5 text-micro text-ink-600">
        Start at
        <input
          type="number"
          min={1}
          max={9999}
          value={options.start}
          onChange={(event) => set({ start: Number(event.target.value) })}
          className="h-8 w-20 rounded-md border border-line bg-paper px-2 text-small text-ink-900 focus-visible:border-carmine-500 focus-visible:outline-none"
        />
      </label>
      <Check
        label="Show on first page"
        checked={options.showOnFirstPage}
        onChange={(showOnFirstPage) => set({ showOnFirstPage })}
      />
      {options.alignment === "outside" && (
        <p className="text-micro text-ink-600">
          Outside puts numbers on the outer edge: left on even pages, right on odd ones. It turns on
          different odd &amp; even pages.
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" size="sm">
          Insert
        </Button>
      </div>
    </form>
  );
}

/** The Header & footer bar, under the toolbar while one is open. */
export function HeaderFooterBar({
  hf,
  onChange,
  onInsert,
  onClose,
}: {
  hf: HeaderFooter;
  onChange: (next: HeaderFooter) => void;
  /** Puts content at the caret in the header place last typed in. */
  onInsert: (content: JSONContent[]) => void;
  onClose: () => void;
}) {
  const [numbering, setNumbering] = useState(false);
  const today = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  // Mouse down without taking focus, so the caret stays in the header.
  const keep = (event: { preventDefault: () => void }) => event.preventDefault();

  return (
    <div
      role="toolbar"
      aria-label="Header and footer"
      data-print-hide
      className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-b border-line bg-carmine-50 px-4 py-1.5"
    >
      <span className="text-small font-bold text-carmine-700">Header &amp; footer</span>
      <span aria-hidden className="h-5 w-px bg-line" />
      <Check
        label="Different first page"
        checked={hf.different_first}
        onChange={(different_first) => onChange({ ...hf, different_first })}
      />
      <Check
        label="Different odd & even pages"
        checked={hf.different_odd_even}
        onChange={(different_odd_even) => onChange({ ...hf, different_odd_even })}
      />
      <span aria-hidden className="h-5 w-px bg-line" />
      <Popover open={numbering} onOpenChange={setNumbering}>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" onMouseDown={keep}>
            Page number <ChevronDownIcon aria-hidden />
          </Button>
        </PopoverTrigger>
        <PopoverContent>
          <PageNumberOptionsForm
            hf={hf}
            onInsert={(options) => {
              onChange(applyPageNumbers(hf, options));
              setNumbering(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <Button
        variant="outline"
        size="sm"
        onMouseDown={keep}
        onClick={() =>
          onInsert([
            { type: "text", text: "Page " },
            { type: "pageNumber" },
            { type: "text", text: " of " },
            { type: "pageCount" },
          ])
        }
      >
        Page x of y
      </Button>
      <Button variant="outline" size="sm" onMouseDown={keep} onClick={() => onInsert([{ type: "text", text: today }])}>
        Date
      </Button>
      <span className="ml-auto text-micro text-ink-600">Applies to every page</span>
      <Button variant="outline" size="sm" onClick={onClose}>
        Close <Kbd>Esc</Kbd>
      </Button>
    </div>
  );
}

// ------------------------------------------------------------ the sheet's own edges

/** The first page's header and the last page's footer. The ones between pages
 *  are drawn by the pagination's widgets; these two sit in the sheet's own
 *  top and bottom margins, where no widget is. */
export function SheetEdges({
  editor,
  hf,
  first,
  last,
}: {
  editor: Editor | null;
  hf: HeaderFooter;
  /** The first page's header and the last page's footer: the margin above
   *  or below, and the text column across, in CSS pixels from the sheet. */
  first: { margin: number; left: number; width: number };
  last: { margin: number; left: number; width: number };
}) {
  const pages = (editor && pageCount(editor.state)) ?? 1;
  const total = String(pages);
  const number = (index: number) => formatPageNumber(hf.numbering.start + index - 1, hf.numbering.format);
  const header = variantsFor(hf, 1).header;
  const footer = variantsFor(hf, pages).footer;
  return (
    <>
      <div
        aria-hidden
        className="folium-hf folium-hf-header folium-hf-edge"
        data-hf-variant={header}
        data-hf-page="1"
        style={{ top: edgeOffset(first.margin), left: first.left, width: first.width, right: "auto" }}
        dangerouslySetInnerHTML={{ __html: slotsHtml(hf[header], number(1), total) }}
      />
      <div
        aria-hidden
        className="folium-hf folium-hf-footer folium-hf-edge"
        data-hf-variant={footer}
        data-hf-page={pages}
        style={{ bottom: edgeOffset(last.margin), left: last.left, width: last.width, right: "auto" }}
        dangerouslySetInnerHTML={{ __html: slotsHtml(hf[footer], number(pages), total) }}
      />
    </>
  );
}

/** Keeps the pages' headers in step with the stored ones. */
export function useHeaderFooterSync(editor: Editor | null, hf: HeaderFooter) {
  useEffect(() => {
    editor?.commands.setHeaderFooter(hf);
  }, [editor, hf]);
}
