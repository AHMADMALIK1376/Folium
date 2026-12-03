/** The Format Inspector's reading of the selection: which style it uses, and
 *  what formatting it has on top of that style.
 *
 * "Always explains the current selection" is the rule, so everything here is
 * computed from the selection as it is now — or, with nothing selected, from
 * the whole paragraph the caret is in, which is what someone means when they
 * ask why "this" looks the way it does.
 */
import type { Editor } from "@tiptap/core";
import type { Mark, Node as PMNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

import { parseFontSize } from "./fontSize";
import { formatOf, type ParagraphFormat } from "./paragraphFormat";
import { resolveStyle, styleIdOf, STYLE_COLOURS, type StyleDef, type Styles } from "./styles";

export type OverrideKind =
  | "color"
  | "fontSize"
  | "fontFamily"
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "highlight"
  | "alignment"
  | "indent"
  | "spacing"
  | "lineSpacing"
  | "tabStops";

export type Override = {
  kind: OverrideKind;
  /** "Colour", "Size"… */
  label: string;
  /** What the text has: "18pt", "Carmine", "On", "On in part", "Mixed: 12pt, 18pt". */
  value: string;
  /** What the style says instead. */
  styleSays: string;
  /** A colour swatch to show beside the value. */
  swatch?: string;
  /** The single value the whole selection has, for Update style to match; none
   *  when it is mixed or only partly applied. */
  uniform?: string | number | boolean;
};

export type Inspection = {
  /** The range inspected: the selection, or the caret's paragraph. */
  from: number;
  to: number;
  /** What is selected, said briefly: a quote of the text, and the paragraphs. */
  summary: string;
  paragraphs: number;
  /** The one style used, or "mixed". */
  styleId: string | "mixed";
  styleIds: string[];
  style: StyleDef | null;
  overrides: Override[];
};

const LABELS: Record<OverrideKind, string> = {
  color: "Colour",
  fontSize: "Size",
  fontFamily: "Font",
  bold: "Bold",
  italic: "Italic",
  underline: "Underline",
  strike: "Strikethrough",
  highlight: "Highlight",
  alignment: "Alignment",
  indent: "Indents",
  spacing: "Spacing",
  lineSpacing: "Line spacing",
  tabStops: "Tab stops",
};

/** The paragraph-format attributes each kind clears. */
const FORMAT_RESET: Partial<Record<OverrideKind, Partial<ParagraphFormat>>> = {
  indent: { indentLeft: null, indentRight: null, indentFirst: null },
  spacing: { spaceBefore: null, spaceAfter: null },
  lineSpacing: { lineHeight: null },
  tabStops: { tabStops: null },
};

const inchText = (v: number) => `${Math.round(v * 100) / 100} in`;

const ALIGN: Record<string, string> = { left: "Left", center: "Centre", right: "Right", justify: "Justified" };

export function colourName(value: string | undefined | null): string {
  if (!value) return "Ink";
  const named = STYLE_COLOURS.find(([hex]) => hex && hex.toLowerCase() === value.toLowerCase());
  return named ? named[1] : value;
}

export function fontName(value: string | undefined | null): string {
  if (!value) return "Default";
  return value.split(",")[0].replace(/["']/g, "").trim();
}

/** The range the inspector looks at. */
export function inspectedRange(state: EditorState): { from: number; to: number } {
  const { from, to, $from } = state.selection;
  if (from !== to) return { from, to };
  const block = $from.parent;
  if (!block.isTextblock) return { from, to };
  return { from: $from.start(), to: $from.end() };
}

function quote(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > 40 ? `“${flat.slice(0, 38).trimEnd()}…”` : `“${flat}”`;
}

/** What the inspector shows for `state`, given the document's styles. */
export function inspect(state: EditorState, styles: Styles): Inspection {
  const { from, to } = inspectedRange(state);
  const blocks: PMNode[] = [];
  state.doc.nodesBetween(from, to, (node) => {
    if (node.isTextblock) {
      blocks.push(node);
      return false;
    }
    return true;
  });
  if (blocks.length === 0) blocks.push(state.selection.$from.parent);

  const styleIds = [...new Set(blocks.map((b) => styleIdOf(b)).filter((id): id is string => !!id))];
  const styleId = styleIds.length === 1 ? styleIds[0] : "mixed";
  const style = styleId === "mixed" ? null : resolveStyle(styles, styleId);

  // Every run of text in the range, and the marks on it.
  const runs: { size: number; marks: readonly Mark[] }[] = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isText) return true;
    const start = Math.max(from, pos);
    const end = Math.min(to, pos + node.nodeSize);
    if (end > start) runs.push({ size: end - start, marks: node.marks });
    return false;
  });
  const total = runs.reduce((n, r) => n + r.size, 0);

  /** The values a textStyle attribute takes across the text: null where unset. */
  const attrValues = (attr: string) =>
    runs.map((r) => (r.marks.find((m) => m.type.name === "textStyle")?.attrs[attr] as string | null | undefined) ?? null);

  const overrides: Override[] = [];

  const valueOverride = (
    kind: "color" | "fontSize" | "fontFamily",
    attr: string,
    show: (v: string) => string,
    styleSays: string,
    swatch?: (v: string) => string,
  ) => {
    const values = attrValues(attr);
    const set = values.filter((v): v is string => !!v);
    if (set.length === 0) return;
    const distinct = [...new Set(set.map(show))];
    const everywhere = set.length === values.length;
    const value =
      distinct.length > 1 || !everywhere
        ? `Mixed: ${[...new Set([...(everywhere ? [] : [styleSays]), ...distinct])].join(", ")}`
        : distinct[0];
    overrides.push({
      kind,
      label: LABELS[kind],
      value,
      styleSays,
      swatch: kind === "color" && distinct.length === 1 && swatch ? swatch(set[0]) : undefined,
      uniform: distinct.length === 1 && everywhere ? (kind === "fontSize" ? parseFontSize(set[0]) ?? undefined : set[0]) : undefined,
    });
  };

  valueOverride("color", "color", colourName, colourName(style?.color), (v) => v);
  valueOverride(
    "fontSize",
    "fontSize",
    (v) => `${parseFontSize(v) ?? v}pt`,
    style?.font_size ? `${style.font_size}pt` : "the default size",
  );
  valueOverride("fontFamily", "fontFamily", fontName, fontName(style?.font_family));

  // Marks that are on or off.
  const toggles: [OverrideKind, string, boolean][] = [
    // Headings are drawn bold by the page when their style says nothing.
    ["bold", "bold", (style?.font_weight ?? (/^heading/.test(styleId) ? 600 : 400)) >= 600],
    ["italic", "italic", !!style?.italic],
    ["underline", "underline", !!style?.underline],
    ["strike", "strike", false],
    ["highlight", "highlight", false],
  ];
  for (const [kind, mark, styleOn] of toggles) {
    const with_ = runs.filter((r) => r.marks.some((m) => m.type.name === mark)).reduce((n, r) => n + r.size, 0);
    if (with_ === 0) continue;
    // Bold on text whose style is already bold changes nothing anyone sees.
    if (styleOn && with_ === total) continue;
    overrides.push({
      kind,
      label: LABELS[kind],
      value: with_ === total ? "On" : "On in part",
      styleSays: styleOn ? "On" : "Off",
      uniform: with_ === total ? true : undefined,
    });
  }

  const aligns = blocks.map((b) => (b.attrs.textAlign as string | null) ?? null);
  const setAligns = aligns.filter((a): a is string => !!a && a !== "left");
  if (setAligns.length) {
    const distinct = [...new Set(setAligns.map((a) => ALIGN[a] ?? a))];
    overrides.push({
      kind: "alignment",
      label: LABELS.alignment,
      value: distinct.length === 1 && setAligns.length === aligns.length ? distinct[0] : `Mixed: ${["Left", ...distinct].join(", ")}`,
      styleSays: "Left",
    });
  }

  // Paragraph layout set on the paragraphs themselves (paragraphFormat.ts).
  const formats = blocks.map((b) => formatOf(b));
  const blockOverride = (kind: OverrideKind, describe: (f: ParagraphFormat) => string | null, styleSays: string) => {
    const said = formats.map(describe);
    const set = said.filter((v): v is string => !!v);
    if (!set.length) return;
    const distinct = [...new Set(set)];
    overrides.push({
      kind,
      label: LABELS[kind],
      value: distinct.length === 1 && set.length === said.length ? distinct[0] : `Mixed: ${[styleSays, ...distinct].join(", ")}`,
      styleSays,
    });
  };
  blockOverride(
    "indent",
    (f) => {
      const parts: string[] = [];
      if (f.indentLeft != null) parts.push(`Left ${inchText(f.indentLeft)}`);
      if (f.indentFirst != null) parts.push(`${f.indentFirst < 0 ? "Hanging" : "First line"} ${inchText(Math.abs(f.indentFirst))}`);
      if (f.indentRight != null) parts.push(`Right ${inchText(f.indentRight)}`);
      return parts.length ? parts.join(" · ") : null;
    },
    "None",
  );
  blockOverride(
    "spacing",
    (f) => {
      const parts: string[] = [];
      if (f.spaceBefore != null) parts.push(`Before ${f.spaceBefore}pt`);
      if (f.spaceAfter != null) parts.push(`After ${f.spaceAfter}pt`);
      return parts.length ? parts.join(" · ") : null;
    },
    style?.space_before != null || style?.space_after != null
      ? [style?.space_before != null && `Before ${style.space_before}pt`, style?.space_after != null && `After ${style.space_after}pt`].filter(Boolean).join(" · ")
      : "The page's own",
  );
  blockOverride("lineSpacing", (f) => (f.lineHeight != null ? String(f.lineHeight) : null), style?.line_height ? String(style.line_height) : "The page's own");
  blockOverride(
    "tabStops",
    (f) => (f.tabStops?.length ? `${f.tabStops.length} stop${f.tabStops.length === 1 ? "" : "s"}` : null),
    "Every 0.5 in",
  );

  const text = state.doc.textBetween(from, to, " ");
  return {
    from,
    to,
    summary: text.trim() ? quote(text) : "An empty paragraph",
    paragraphs: blocks.length,
    styleId,
    styleIds,
    style,
    overrides,
  };
}

/** Takes one kind of formatting off the inspected range, in one undo step.
 *  The caret is put back where it was. */
export function resetOverride(editor: Editor, styles: Styles, kind: OverrideKind) {
  const { from, to } = inspect(editor.state, styles);
  const { from: selFrom, to: selTo } = editor.state.selection;
  let chain = editor.chain().focus().setTextSelection({ from, to });
  switch (kind) {
    case "color":
      chain = chain.unsetColor();
      break;
    case "fontSize":
      chain = chain.unsetFontSize();
      break;
    case "fontFamily":
      chain = chain.unsetFontFamily();
      break;
    case "alignment":
      chain = chain.unsetTextAlign();
      break;
    case "indent":
    case "spacing":
    case "lineSpacing":
    case "tabStops":
      chain = chain.setParagraphFormat(FORMAT_RESET[kind]!);
      break;
    default:
      chain = chain.unsetMark(kind);
  }
  chain.setTextSelection({ from: selFrom, to: selTo }).run();
}

/** Takes every kind off, in one undo step. */
export function resetAll(editor: Editor, styles: Styles) {
  const { from, to, overrides } = inspect(editor.state, styles);
  const { from: selFrom, to: selTo } = editor.state.selection;
  let chain = editor.chain().focus().setTextSelection({ from, to });
  for (const o of overrides) {
    if (o.kind === "color") chain = chain.unsetColor();
    else if (o.kind === "fontSize") chain = chain.unsetFontSize();
    else if (o.kind === "fontFamily") chain = chain.unsetFontFamily();
    else if (o.kind === "alignment") chain = chain.unsetTextAlign();
    else if (FORMAT_RESET[o.kind]) chain = chain.setParagraphFormat(FORMAT_RESET[o.kind]!);
    else chain = chain.unsetMark(o.kind);
  }
  chain.setTextSelection({ from: selFrom, to: selTo }).run();
}

/** What a style becomes if it takes on the selection's formatting: only the
 *  overrides the whole selection shares, and only those a style can hold.
 *  Alignment is not one of them: styles here do not set alignment. */
export function styleMatching(style: StyleDef, overrides: Override[]): { next: StyleDef; taken: OverrideKind[] } {
  const next: StyleDef = { ...style };
  const taken: OverrideKind[] = [];
  for (const o of overrides) {
    if (o.uniform === undefined) continue;
    if (o.kind === "color" && typeof o.uniform === "string" && /^#[0-9a-f]{6}$/i.test(o.uniform)) next.color = o.uniform;
    else if (o.kind === "fontSize" && typeof o.uniform === "number" && o.uniform >= 6 && o.uniform <= 96) next.font_size = o.uniform;
    else if (o.kind === "fontFamily" && typeof o.uniform === "string") next.font_family = o.uniform;
    else if (o.kind === "bold") next.font_weight = 700;
    else if (o.kind === "italic") next.italic = true;
    else if (o.kind === "underline") next.underline = true;
    else continue;
    taken.push(o.kind);
  }
  return { next, taken };
}

/** Update style to match: the style takes on the selection's shared
 *  formatting, which the text then no longer needs on top — one undo step for
 *  the lot, so every paragraph using the style changes and this one looks the
 *  same as before. Returns what was taken, for the toast. */
export function updateStyleToMatch(editor: Editor, styles: Styles): OverrideKind[] {
  const inspection = inspect(editor.state, styles);
  const { styleId } = inspection;
  if (styleId === "mixed" || !styles[styleId]) return [];
  const { next, taken } = styleMatching(styles[styleId], inspection.overrides);
  if (!taken.length) return [];
  const { from: selFrom, to: selTo } = editor.state.selection;
  let chain = editor.chain().focus().setStyles({ ...styles, [styleId]: next }).setTextSelection({ from: inspection.from, to: inspection.to });
  for (const kind of taken) {
    if (kind === "color") chain = chain.unsetColor();
    else if (kind === "fontSize") chain = chain.unsetFontSize();
    else if (kind === "fontFamily") chain = chain.unsetFontFamily();
    else chain = chain.unsetMark(kind);
  }
  chain.setTextSelection({ from: selFrom, to: selTo }).run();
  return taken;
}
