/** Paragraph layout (#61): indents, spacing, line spacing and tab stops, set
 *  on a paragraph or heading directly, on top of its style.
 *
 * Stored as attributes, in the units Word states them in: indents and tab
 * stops in inches, spacing in points, line spacing as a multiple. `indentLeft`
 * is where the paragraph's lines start; `indentFirst` moves the first line from
 * there — positive for a first-line indent, negative for a hanging one.
 *
 * Unset means "as the style says", so a paragraph nobody touched carries none
 * of these and every document from before looks exactly as it did.
 *
 * Markdown cannot carry any of it: lossy.ts names it before an export drops it.
 */
import { Extension, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

export const PARAGRAPH_TYPES = ["paragraph", "heading"];

export type TabAlign = "left" | "center" | "right" | "decimal";
export type TabStop = { pos: number; align: TabAlign };

export type ParagraphFormat = {
  indentLeft: number | null;
  indentRight: number | null;
  indentFirst: number | null;
  spaceBefore: number | null;
  spaceAfter: number | null;
  lineHeight: number | null;
  tabStops: TabStop[] | null;
};

export const FORMAT_KEYS: (keyof ParagraphFormat)[] = [
  "indentLeft",
  "indentRight",
  "indentFirst",
  "spaceBefore",
  "spaceAfter",
  "lineHeight",
  "tabStops",
];

/** Bounds, so a stray drag or a pasted style cannot push text off the page. */
export const LIMITS = { indent: [-3, 6] as const, space: [0, 96] as const, line: [0.8, 3] as const, tab: [0, 10] as const };

export const LINE_SPACINGS: [number | null, string][] = [
  [1, "Single"],
  [1.15, "1.15"],
  [1.5, "1.5"],
  [2, "Double"],
];

/** A tab without stops of its own goes to the next half inch. */
export const DEFAULT_TAB = 0.5;
export const PX_PER_IN = 96;

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places = 4) => Math.round(v * 10 ** places) / 10 ** places;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** "2.5:left,4.67:decimal" ⇄ stops, for the HTML attribute. */
export function parseTabStops(raw: string | null): TabStop[] | null {
  if (!raw) return null;
  const stops = raw
    .split(",")
    .map((part) => {
      const [pos, align] = part.split(":");
      const p = Number(pos);
      const a = (["left", "center", "right", "decimal"] as const).find((x) => x === align) ?? "left";
      return Number.isFinite(p) ? { pos: clamp(p, LIMITS.tab), align: a } : null;
    })
    .filter((s): s is TabStop => !!s);
  return stops.length ? sortStops(stops) : null;
}

export const formatTabStops = (stops: TabStop[]) => stops.map((s) => `${round(s.pos)}:${s.align}`).join(",");

export function sortStops(stops: TabStop[]): TabStop[] {
  const seen = new Map<number, TabStop>();
  for (const s of stops) seen.set(round(s.pos, 2), { pos: round(s.pos), align: s.align });
  return [...seen.values()].sort((a, b) => a.pos - b.pos).slice(0, 20);
}

/** The format a paragraph carries. */
export function formatOf(node: PMNode): ParagraphFormat {
  const a = node.attrs;
  return {
    indentLeft: num(a.indentLeft),
    indentRight: num(a.indentRight),
    indentFirst: num(a.indentFirst),
    spaceBefore: num(a.spaceBefore),
    spaceAfter: num(a.spaceAfter),
    lineHeight: num(a.lineHeight),
    tabStops: Array.isArray(a.tabStops) && a.tabStops.length ? (a.tabStops as TabStop[]) : null,
  };
}

export const hasParagraphFormat = (node: PMNode) =>
  PARAGRAPH_TYPES.includes(node.type.name) && FORMAT_KEYS.some((k) => formatOf(node)[k] != null);

/** The CSS a format sets. Only what it sets. */
export function formatCss(f: Partial<ParagraphFormat>): string {
  const out: string[] = [];
  if (f.indentLeft != null) out.push(`margin-left: ${f.indentLeft}in`);
  if (f.indentRight != null) out.push(`margin-right: ${f.indentRight}in`);
  if (f.indentFirst != null) out.push(`text-indent: ${f.indentFirst}in`);
  if (f.spaceBefore != null) out.push(`margin-top: ${f.spaceBefore}pt`);
  if (f.spaceAfter != null) out.push(`margin-bottom: ${f.spaceAfter}pt`);
  if (f.lineHeight != null) out.push(`line-height: ${f.lineHeight}`);
  return out.join("; ");
}

const inches = (v: string) => {
  const m = /^(-?[\d.]+)(in|px|pt)$/.exec(v.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "in" ? n : m[2] === "pt" ? n / 72 : n / PX_PER_IN;
};
const points = (v: string) => {
  const m = /^([\d.]+)(pt|px|in)$/.exec(v.trim());
  if (!m) return null;
  const n = Number(m[1]);
  return m[2] === "pt" ? n : m[2] === "in" ? n * 72 : (n * 72) / PX_PER_IN;
};

/** Every attribute renders the whole format at once, from the first one
 *  set, so the paragraph gets one style attribute. */
function attribute(key: keyof ParagraphFormat, parse: (el: HTMLElement) => unknown) {
  return {
    default: null,
    parseHTML: parse,
    renderHTML: (attrs: Record<string, unknown>) => {
      if (key === "tabStops") {
        const stops = attrs.tabStops as TabStop[] | null;
        return stops?.length ? { "data-tabs": formatTabStops(stops) } : {};
      }
      if (attrs[key] == null) return {};
      return { style: formatCss({ [key]: attrs[key] } as Partial<ParagraphFormat>) };
    },
  };
}

/** The attributes and the commands that set them. Part of the schema
 *  (baseExtensions), so every editor can read and change them. */
export const ParagraphFormatAttributes = Extension.create({
  name: "paragraphFormatAttributes",

  addCommands() {
    return {
      setParagraphFormat:
        (patch) =>
        ({ state, tr, dispatch }) => {
          const t = dispatch ? tr : state.tr;
          const changed = applyFormat(t, state, patch);
          // Its own undo step, never merged into the typing before it.
          if (changed && dispatch) closeHistory(t);
          return changed;
        },
      indentParagraph:
        (delta) =>
        ({ state, tr, dispatch, commands }) => {
          if (inList(state)) return delta > 0 ? commands.sinkListItem("listItem") : commands.liftListItem("listItem");
          const t = dispatch ? tr : state.tr;
          if (dispatch) closeHistory(t);
          return applyFormat(t, state, (f) => {
            const left = (f.indentLeft ?? 0) + delta;
            // A hanging first line must not go past the page edge.
            const floor = f.indentFirst != null && f.indentFirst < 0 ? -f.indentFirst : 0;
            return { indentLeft: Math.max(floor, left) };
          });
        },
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: PARAGRAPH_TYPES,
        attributes: {
          indentLeft: attribute("indentLeft", (el) => (el.style.marginLeft ? inches(el.style.marginLeft) : null)),
          indentRight: attribute("indentRight", (el) => (el.style.marginRight ? inches(el.style.marginRight) : null)),
          indentFirst: attribute("indentFirst", (el) => (el.style.textIndent ? inches(el.style.textIndent) : null)),
          spaceBefore: attribute("spaceBefore", (el) => (el.style.marginTop ? points(el.style.marginTop) : null)),
          spaceAfter: attribute("spaceAfter", (el) => (el.style.marginBottom ? points(el.style.marginBottom) : null)),
          lineHeight: attribute("lineHeight", (el) => {
            const v = Number(el.style.lineHeight);
            return el.style.lineHeight && Number.isFinite(v) && v > 0 ? clamp(v, LIMITS.line) : null;
          }),
          tabStops: attribute("tabStops", (el) => parseTabStops(el.getAttribute("data-tabs"))),
        },
      },
    ];
  },
});

/** The paragraphs and headings in the selection, or the caret's. */
export function selectedParagraphs(state: EditorState): { node: PMNode; pos: number }[] {
  const out: { node: PMNode; pos: number }[] = [];
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (PARAGRAPH_TYPES.includes(node.type.name)) {
      out.push({ node, pos });
      return false;
    }
    return true;
  });
  if (!out.length) {
    const { $from } = state.selection;
    for (let d = $from.depth; d > 0; d--) {
      const node = $from.node(d);
      if (PARAGRAPH_TYPES.includes(node.type.name)) return [{ node, pos: $from.before(d) }];
    }
  }
  return out;
}

/** The selection's format: each field the value every paragraph shares, or
 *  null where they differ or none sets it. */
export function sharedFormat(state: EditorState): ParagraphFormat {
  const formats = selectedParagraphs(state).map((p) => formatOf(p.node));
  const out = {} as ParagraphFormat;
  for (const key of FORMAT_KEYS) {
    const values = formats.map((f) => JSON.stringify(f[key]));
    (out as Record<string, unknown>)[key] = values.length && values.every((v) => v === values[0]) ? formats[0][key] : null;
  }
  return out;
}

/** Cleans a patch: rounds, bounds, and drops what equals "unset". */
export function cleanFormat(patch: Partial<ParagraphFormat>): Partial<ParagraphFormat> {
  const out: Partial<ParagraphFormat> = {};
  for (const [k, v] of Object.entries(patch) as [keyof ParagraphFormat, unknown][]) {
    if (v == null) {
      (out as Record<string, unknown>)[k] = null;
      continue;
    }
    if (k === "tabStops") {
      const stops = sortStops(v as TabStop[]);
      out.tabStops = stops.length ? stops : null;
    } else if (k === "lineHeight") out.lineHeight = round(clamp(v as number, LIMITS.line), 2);
    else if (k === "spaceBefore" || k === "spaceAfter") out[k] = round(clamp(v as number, LIMITS.space), 1);
    else {
      // Zero is the page's own indent: stored as unset.
      const n = round(clamp(v as number, LIMITS.indent));
      (out as Record<string, unknown>)[k] = n === 0 ? null : n;
    }
  }
  return out;
}

/** Applies `patch` to every selected paragraph, or to each by a function of its
 *  own format, on `tr`. Returns whether anything changed. */
export function applyFormat(
  tr: Transaction,
  state: EditorState,
  patch: Partial<ParagraphFormat> | ((f: ParagraphFormat) => Partial<ParagraphFormat>),
): boolean {
  let changed = false;
  for (const { node, pos } of selectedParagraphs(state)) {
    const next = cleanFormat(typeof patch === "function" ? patch(formatOf(node)) : patch);
    const attrs = { ...node.attrs, ...next };
    if (JSON.stringify(attrs) === JSON.stringify(node.attrs)) continue;
    tr.setNodeMarkup(tr.mapping.map(pos), undefined, attrs);
    changed = true;
  }
  return changed;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    paragraphFormat: {
      /** Sets these fields on the selected paragraphs; null clears one. */
      setParagraphFormat: (patch: Partial<ParagraphFormat>) => ReturnType;
      /** Moves the left indent by `delta` inches (in a list: nests or lifts). */
      indentParagraph: (delta: number) => ReturnType;
    };
  }
}

/** Tab, Shift+Tab, Esc-then-Tab, and tabs drawn to their stops: behaviour
 *  for the editing view, so outside the schema list. */
export const ParagraphFormat = Extension.create({
  name: "paragraphFormat",

  addKeyboardShortcuts() {
    const plain = (editor: Editor) => {
      const { state } = editor;
      // Tables, lists and code blocks keep their own Tab.
      if (escapedFrom.has(editor.view.dom) || inTable(state) || inList(state) || state.selection.$from.parent.type.name === "codeBlock") return null;
      return state;
    };
    return {
      Tab: ({ editor }) => {
        const state = plain(editor);
        escapedFrom.delete(editor.view.dom);
        if (!state) return false;
        const { $from, empty } = state.selection;
        if (empty && $from.parentOffset === 0 && PARAGRAPH_TYPES.includes($from.parent.type.name)) {
          return editor.commands.indentParagraph(DEFAULT_TAB);
        }
        return editor.commands.insertContent("\t");
      },
      "Shift-Tab": ({ editor }) => {
        const state = plain(editor);
        escapedFrom.delete(editor.view.dom);
        if (!state) return false;
        return editor.commands.indentParagraph(-DEFAULT_TAB);
      },
    };
  },

  addProseMirrorPlugins() {
    return [tabsPlugin(), escapePlugin()];
  },
});

/** Editors where Esc was the last key: their next Tab leaves the document. */
const escapedFrom = new WeakSet<HTMLElement>();

/** Esc, then Tab, leaves the document, so Tab never traps the keyboard.
 *  Heard on the element itself, before any other handler can claim the key. */
function escapePlugin() {
  return new Plugin({
    view: (view) => {
      const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") escapedFrom.add(view.dom);
        else if (event.key !== "Tab" && event.key !== "Shift") escapedFrom.delete(view.dom);
      };
      view.dom.addEventListener("keydown", onKey, true);
      return { destroy: () => view.dom.removeEventListener("keydown", onKey, true) };
    },
  });
}

function inList(state: EditorState) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === "listItem") return true;
  return false;
}
function inTable(state: EditorState) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if (/^table(Cell|Header)$/.test($from.node(d).type.name)) return true;
  return false;
}

// ------------------------------------------------------------- tab widths

/** Where each tab in a line ends, given where it starts and how wide the text
 *  after it is (up to the next tab): the next stop past `x`, aligned as the
 *  stop says. All in px from the column's left edge. Exported for tests. */
export function tabWidths(start: number, segments: number[], stops: TabStop[] | null, decimals: number[] = []): number[] {
  const custom = (stops ?? []).map((s) => ({ px: s.pos * PX_PER_IN, align: s.align }));
  const widths: number[] = [];
  let x = start + (segments[0] ?? 0);
  for (let i = 1; i < segments.length; i++) {
    const seg = segments[i];
    const before = decimals[i] ?? seg;
    const stop = custom.find((s) => s.px > x + 0.5);
    let end: number;
    if (stop) {
      const lead = stop.align === "right" ? seg : stop.align === "center" ? seg / 2 : stop.align === "decimal" ? before : 0;
      end = Math.max(x, stop.px - lead);
    } else {
      // Past the last stop of its own: the next half inch.
      const step = DEFAULT_TAB * PX_PER_IN;
      end = (Math.floor((x + 0.5) / step) + 1) * step;
    }
    widths.push(Math.max(1, end - x));
    x = end + seg;
  }
  return widths;
}

const tabsKey = new PluginKey<DecorationSet>("paragraphTabs");

/** Text width between two document positions, as laid out now. */
function widthBetween(view: EditorView, from: number, to: number): number {
  if (to <= from) return 0;
  try {
    const a = view.domAtPos(from);
    const b = view.domAtPos(to);
    const range = document.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset);
    return range.getBoundingClientRect().width;
  } catch {
    return 0;
  }
}

/** Tabs drawn to their stops: each "\t" gets an inline width computed from
 *  the text around it, measured with every tab at zero width, so drawing them
 *  never changes the measurement and nothing loops. */
function tabsPlugin() {
  let pending = false;
  return new Plugin<DecorationSet>({
    key: tabsKey,
    state: {
      init: () => DecorationSet.empty,
      apply: (tr, set) => {
        const next = tr.getMeta(tabsKey) as DecorationSet | undefined;
        return next ?? set.map(tr.mapping, tr.doc);
      },
    },
    props: {
      decorations: (state) => tabsKey.getState(state),
    },
    view: (view) => {
      const measure = () => {
        pending = false;
        if (view.isDestroyed) return;
        const decos: Decoration[] = [];
        view.state.doc.descendants((node, pos) => {
          if (!node.isTextblock) return true;
          if (!PARAGRAPH_TYPES.includes(node.type.name) || !node.textContent.includes("\t")) return false;
          const dom = view.nodeDOM(pos) as HTMLElement | null;
          const column = dom?.parentElement;
          if (!dom || !column) return false;
          const colLeft = column.getBoundingClientRect().left + parseFloat(getComputedStyle(column).paddingLeft || "0");
          const first = parseFloat(getComputedStyle(dom).textIndent || "0") || 0;
          const left = dom.getBoundingClientRect().left - colLeft;
          // Tabs and the text between them, in document positions.
          const tabs: number[] = [];
          node.forEach((child, offset) => {
            if (!child.isText) return;
            const text = child.text ?? "";
            for (let i = 0; i < text.length; i++) if (text[i] === "\t") tabs.push(pos + 1 + offset + i);
          });
          const bounds = [pos + 1, ...tabs.map((t) => t), pos + 1 + node.content.size];
          const segments: number[] = [];
          const decimals: number[] = [];
          for (let i = 0; i < bounds.length - 1; i++) {
            const from = i === 0 ? bounds[0] : bounds[i] + 1;
            const to = bounds[i + 1];
            segments.push(widthBetween(view, from, to));
            const seg = view.state.doc.textBetween(from, to);
            const dot = seg.search(/[.,]\d/);
            decimals.push(dot >= 0 ? widthBetween(view, from, from + dot) : segments[i]);
          }
          const widths = tabWidths(left + first, segments, formatOf(node).tabStops, decimals);
          tabs.forEach((at, i) => {
            decos.push(
              Decoration.inline(at, at + 1, {
                class: "folium-tab",
                style: `display:inline-block;width:${Math.round(widths[i])}px`,
              }),
            );
          });
          return false;
        });
        const set = DecorationSet.create(view.state.doc, decos);
        const old = tabsKey.getState(view.state);
        const same = old && sameDecos(old, set, view.state.doc);
        if (!same) view.dispatch(view.state.tr.setMeta(tabsKey, set).setMeta("addToHistory", false));
      };
      const schedule = () => {
        if (pending) return;
        pending = true;
        requestAnimationFrame(measure);
      };
      schedule();
      return {
        update: (v, prev) => {
          if (v.state.doc !== prev.doc || tabsKey.getState(v.state) === undefined) schedule();
        },
      };
    },
  });
}

function sameDecos(a: DecorationSet, b: DecorationSet, doc: PMNode) {
  const x = a.find(0, doc.content.size).map((d) => `${d.from}:${(d as unknown as { type: { attrs: { style: string } } }).type.attrs.style}`);
  const y = b.find(0, doc.content.size).map((d) => `${d.from}:${(d as unknown as { type: { attrs: { style: string } } }).type.attrs.style}`);
  return x.join("|") === y.join("|");
}
