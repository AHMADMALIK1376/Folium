/** Paragraph styles: what each kind of paragraph looks like, kept with the
 *  document, and the CSS that makes every paragraph follow its style.
 *
 * A paragraph refers to its style; it does not copy it. Plain paragraphs and
 * headings use the built-in styles by their node type (a paragraph is
 * "normal", an H2 "heading2"), so every document from before styles existed is
 * already styled correctly. Any other style — Title, Caption, one of the
 * author's own — is a `styleId` attribute on the paragraph or heading. Either
 * way the look comes from one place, the style, which is the rule this exists
 * for: change Heading 2 and every H2 changes.
 *
 * Stored as documents.styles (backend app/schemas/styles.py, which bounds every
 * field). Null there means the default set below.
 */
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

export type FontWeight = 400 | 500 | 600 | 700 | 800;

/** How a style looks. Every field optional: unset means inherit, from the
 *  style it is based on, and in the end from the page. Sizes in points. */
export type StyleDef = {
  name: string;
  based_on?: string;
  font_family?: string;
  font_size?: number;
  font_weight?: FontWeight;
  color?: string;
  italic?: boolean;
  underline?: boolean;
  space_before?: number;
  space_after?: number;
  line_height?: number;
  keep_with_next?: boolean;
  page_break_before?: boolean;
  /** Headings only: drawn with their outline number, 1 / 1.1 / 1.1.1. */
  numbered?: boolean;
};

export type Styles = Record<string, StyleDef>;

/** The styles every document starts with. Normal and the headings set nothing
 *  of their own, so a document keeps looking exactly as Folium always drew it
 *  until someone changes one. */
export const DEFAULT_STYLES: Styles = {
  normal: { name: "Normal" },
  title: { name: "Title", based_on: "normal", font_size: 26, font_weight: 700, space_after: 6, line_height: 1.15 },
  subtitle: { name: "Subtitle", based_on: "normal", font_size: 13, color: "#555050", space_after: 12 },
  heading1: { name: "Heading 1" },
  heading2: { name: "Heading 2" },
  heading3: { name: "Heading 3" },
  caption: { name: "Caption", based_on: "normal", font_size: 9, color: "#555050" },
};

/** The order the menu lists them in: the defaults first, then the author's. */
export function orderedStyleIds(styles: Styles): string[] {
  const builtIn = Object.keys(DEFAULT_STYLES).filter((id) => id in styles);
  return [...builtIn, ...Object.keys(styles).filter((id) => !(id in DEFAULT_STYLES))];
}

export const isHeadingStyle = (id: string) => /^heading[1-3]$/.test(id);

/** The style a paragraph or heading uses. */
export function styleIdOf(node: PMNode): string | null {
  if (node.type.name !== "paragraph" && node.type.name !== "heading") return null;
  const own = node.attrs.styleId as string | null | undefined;
  if (own) return own;
  return node.type.name === "heading" ? `heading${node.attrs.level}` : "normal";
}

/** The style at the selection: one id, "mixed" for several, or null when the
 *  selection holds no paragraph (inside a code block, say). */
export function styleAtSelection(state: EditorState): string | null {
  const ids = new Set<string>();
  const { from, to } = state.selection;
  state.doc.nodesBetween(from, to, (node) => {
    const id = styleIdOf(node);
    if (id) ids.add(id);
    return !node.isTextblock;
  });
  if (ids.size === 0) {
    const id = styleIdOf(state.selection.$from.parent);
    return id;
  }
  return ids.size === 1 ? [...ids][0] : "mixed";
}

/** Whether the paragraph at the caret has formatting of its own on top of its
 *  style: a font, size or colour on its text, or an alignment. */
export function hasOwnFormatting(state: EditorState): boolean {
  const block = state.selection.$from.parent;
  if (block.attrs.textAlign) return true;
  // Indents, spacing, line spacing or tab stops of its own (paragraphFormat.ts).
  for (const key of ["indentLeft", "indentRight", "indentFirst", "spaceBefore", "spaceAfter", "lineHeight"]) {
    if (block.attrs[key] != null) return true;
  }
  if (Array.isArray(block.attrs.tabStops) && block.attrs.tabStops.length) return true;
  let own = false;
  block.forEach((child) => {
    for (const mark of child.marks) {
      if (mark.type.name === "textStyle" && (mark.attrs.fontFamily || mark.attrs.fontSize || mark.attrs.color)) own = true;
    }
  });
  return own;
}

/** How many paragraphs use each style. */
export function styleUsage(doc: PMNode): Record<string, number> {
  const count: Record<string, number> = {};
  doc.descendants((node) => {
    const id = styleIdOf(node);
    if (id) count[id] = (count[id] ?? 0) + 1;
    return !node.isTextblock;
  });
  return count;
}

/** A style with what it inherits filled in. Cycles and missing parents stop
 *  the walk rather than looping. */
export function resolveStyle(styles: Styles, id: string): StyleDef | null {
  const chain: StyleDef[] = [];
  const seen = new Set<string>();
  let at: string | undefined = id;
  while (at && styles[at] && !seen.has(at)) {
    seen.add(at);
    chain.unshift(styles[at]);
    at = styles[at].based_on;
  }
  if (chain.length === 0) return null;
  return Object.assign({}, ...chain, { name: styles[id].name, based_on: styles[id].based_on });
}

/** The CSS declarations a resolved style sets. Only what it sets: anything
 *  else stays as the page draws it. */
export function declarations(style: StyleDef): string[] {
  const out: string[] = [];
  if (style.font_family) out.push(`font-family: ${style.font_family}`);
  if (style.font_size) out.push(`font-size: ${style.font_size}pt`);
  if (style.font_weight) out.push(`font-weight: ${style.font_weight}`);
  if (style.color) out.push(`color: ${style.color}`);
  if (style.italic != null) out.push(`font-style: ${style.italic ? "italic" : "normal"}`);
  if (style.underline != null) out.push(`text-decoration: ${style.underline ? "underline" : "none"}`);
  if (style.space_before != null) out.push(`margin-top: ${style.space_before}pt`);
  if (style.space_after != null) out.push(`margin-bottom: ${style.space_after}pt`);
  if (style.line_height) out.push(`line-height: ${style.line_height}`);
  return out;
}

const SAFE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Where each style applies, as a selector inside the document. */
function selectorFor(id: string): string {
  const scope = ".folium-prose";
  if (id === "normal") return `${scope} p:not([data-style])`;
  const heading = /^heading([1-3])$/.exec(id);
  if (heading) return `${scope} h${heading[1]}:not([data-style])`;
  return `${scope} [data-style="${id}"]`;
}

/** Whether any heading level is numbered. */
export const headingsNumbered = (styles: Styles) =>
  [1, 2, 3].some((level) => styles[`heading${level}`]?.numbered);

/** The highest heading level the document uses, counting only the headings
 *  numbering counts. Numbers start there: a document whose top headings are
 *  H2s numbers them 1, 2, 3, not 0.1, 0.2, 0.3. */
export function topHeadingLevel(doc: PMNode): number {
  let top = 3;
  doc.descendants((node) => {
    if (node.type.name === "heading") {
      if (!node.attrs.styleId) top = Math.min(top, Math.min(Math.max(Number(node.attrs.level) || 1, 1), 3));
      return false;
    }
    return !node.isTextblock;
  });
  return top;
}

/** The CSS counters that number headings, from level `top` down. Every level
 *  counts once any level is numbered, so an H2 under the second H1 is 2.1 even
 *  when only H2s show their numbers; only the numbered levels draw them.
 *  Headings given another style are not counted, here or in headingNumbers,
 *  and the style menu's samples are not numbered. */
function numberingCss(styles: Styles, top: number): string[] {
  if (!headingsNumbered(styles)) return [];
  const scope = ".folium-prose:not(.folium-style-preview)";
  const levels = [1, 2, 3].filter((l) => l >= top);
  const counter = (l: number) => `folium-h${l}`;
  const rules = [`${scope} { counter-reset: ${levels.map(counter).join(" ")}; }`];
  for (const level of levels) {
    const lower = levels.filter((l) => l > level).map(counter);
    rules.push(
      `${scope} h${level}:not([data-style]) { counter-increment: ${counter(level)};${lower.length ? ` counter-reset: ${lower.join(" ")};` : ""} }`,
    );
  }
  for (const level of levels) {
    if (!styles[`heading${level}`]?.numbered) continue;
    const content = levels
      .filter((l) => l <= level)
      .map((l) => `counter(${counter(l)})`)
      .join(' "." ');
    rules.push(
      `${scope} h${level}:not([data-style])::before { content: ${content}; margin-right: 0.6em; font-variant-numeric: tabular-nums; }`,
    );
  }
  return rules;
}

/** Each heading's number, by position, as the page draws it: "2", "2.1",
 *  "2.1.3". Empty when no heading level is numbered. The outline and the
 *  table of contents read this, so they show the same numbers as the page. */
export function headingNumbers(doc: PMNode, styles: Styles): Map<number, string> {
  const out = new Map<number, string>();
  if (!headingsNumbered(styles)) return out;
  const top = topHeadingLevel(doc);
  const count = [0, 0, 0];
  doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return !node.isTextblock;
    if (node.attrs.styleId) return false;
    const level = Math.min(Math.max(Number(node.attrs.level) || 1, 1), 3);
    count[level - 1] += 1;
    for (let i = level; i < 3; i++) count[i] = 0;
    if (styles[`heading${level}`]?.numbered) out.set(pos, count.slice(top - 1, level).join("."));
    return false;
  });
  return out;
}

/** The stylesheet that draws every paragraph from its style. */
export function stylesCss(styles: Styles, { topHeading = 1 }: { topHeading?: number } = {}): string {
  const rules: string[] = numberingCss(styles, topHeading);
  for (const id of Object.keys(styles)) {
    // Ids are bounded on the server too; this keeps a bad one out of a selector.
    if (!SAFE_ID.test(id)) continue;
    const style = resolveStyle(styles, id);
    if (!style) continue;
    const decls = declarations(style);
    if (decls.length) rules.push(`${selectorFor(id)} { ${decls.join("; ")}; }`);
    // On paper, where the browser lays out the pages.
    const print: string[] = [];
    if (style.keep_with_next) print.push("break-after: avoid");
    if (style.page_break_before) print.push("break-before: page");
    if (print.length) rules.push(`@media print { ${selectorFor(id)} { ${print.join("; ")}; } }`);
  }
  return rules.join("\n");
}

/** "14pt · Inter · Semibold": what a style sets, for the menu. */
export function describeStyle(style: StyleDef | null): string {
  if (!style) return "";
  const weight = { 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra bold" } as const;
  const parts: string[] = [];
  if (style.font_size) parts.push(`${style.font_size}pt`);
  if (style.font_family) parts.push(style.font_family.split(",")[0].replace(/["']/g, "").trim());
  if (style.font_weight) parts.push(weight[style.font_weight]);
  if (style.italic) parts.push("Italic");
  return parts.join(" · ");
}

/** An id for a new style from its name: "Pull quote" → "pull-quote", made
 *  unique within the set. */
export function newStyleId(styles: Styles, name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "style";
  let id = /^[a-z0-9]/.test(base) ? base : `s-${base}`;
  for (let n = 2; id in styles; n++) id = `${base}-${n}`;
  return id;
}

/** The document's styles, or the defaults when it has never changed one;
 *  any default the stored set lacks is filled in. */
export function withDefaultStyles(stored: Styles | null | undefined): Styles {
  return { ...DEFAULT_STYLES, ...(stored ?? {}) };
}

/** The colours a style can be given: the page's inks, and two for emphasis.
 *  Fixed, not themed: they are the document's colours, printed as chosen. */
export const STYLE_COLOURS: [string, string][] = [
  ["", "Inherit"],
  ["#1f1a1a", "Ink"],
  ["#555050", "Grey"],
  ["#d41f26", "Carmine"],
  ["#2563a8", "Blue"],
  ["#1f7a4d", "Green"],
];
