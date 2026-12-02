/**
 * Page view: pages drawn over a contenteditable that does not have any.
 *
 * A browser does not paginate a contenteditable, so this measures the laid-out
 * document and paints page boundaries over it: a widget decoration wherever a
 * page ends, as tall as the rest of that page plus the bottom margin, the gap
 * between sheets and the next page's top margin. Nothing is added to the
 * document, so saving, collaboration and export are untouched. Spike #53 has
 * the measurements behind this design (docs/spikes/53-pagination.md).
 *
 * - Breaks fall between leaf blocks (paragraphs, headings, list-item
 *   paragraphs, code blocks, tables, images). A block that does not fit moves
 *   to the next page; a heading moves with the block after it.
 * - A paragraph is split at the first line that crosses the bottom of the
 *   page, as Word does, with widow and orphan control: the widget sits inside
 *   the paragraph at the start of that line and is displayed as a block.
 * - A manual page break (pageBreak.ts) always starts a new page.
 * - A table, image or code block taller than a page overflows it.
 *
 * Measuring: in the animation frame after the document changes, every leaf
 * block (and the lines of any paragraph that crosses a page end) is read in
 * one forced layout and converted to "natural" coordinates — where it would
 * sit with no breaks — by subtracting the heights of the widgets above it.
 * If the document is as tall as before (most keystrokes), the measurement is
 * skipped; if not, it stops a page below the viewport. A full pass runs when
 * typing pauses. When only heights changed, the widgets are resized in place
 * rather than redrawn.
 *
 * Print: each widget collapses to nothing and forces a page break, so the PDF
 * breaks where the screen does rather than where Chrome would have chosen.
 */
import { Extension } from "@tiptap/core";

import { formatPageNumber, slotsHtml, variantsFor, type HeaderFooter } from "./headerFooter";
import { geometryOfSection, type SectionSetup } from "./sections";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

export interface PageGeometry {
  /** Whole sheet height, px. */
  pageHeight: number;
  marginTop: number;
  marginBottom: number;
  /** Space between sheets on screen, px. */
  gap: number;
  /** Sheet width and side margins, px: where headers sit across the page, and
   *  how wide each section's pages are drawn. Optional for callers (the #53
   *  benchmark harness) that only paginate. */
  pageWidth?: number;
  marginLeft?: number;
  marginRight?: number;
}

export interface PageBreak {
  /** Document position the widget sits at. */
  pos: number;
  /** Widget height, px. */
  height: number;
  /** The page that starts after this break, 2-based. */
  page: number;
  /** Inside a paragraph rather than between blocks. */
  inline: boolean;
  /** Where the band between sheets starts inside the widget, px. */
  bandTop: number;
  /** Negative top margin that cancels the margin collapse the widget breaks
   *  up, so it displaces the text by exactly its height. */
  collapse: number;
  /** The section of the page that starts after this break: 0 is the
   *  document's own setup, 1 the first section break's, and so on. */
  section: number;
}

export interface PaginationStats {
  pages: number;
  /** Milliseconds spent measuring and computing, last run. */
  measureMs: number;
  /** Milliseconds spent applying new breaks to the view, 0 if none moved. */
  dispatchMs: number;
  breaks: PageBreak[];
}

export interface PaginationOptions extends PageGeometry {
  /** Page view on (true) or continuous view (false) to begin with. */
  enabled: boolean;
  /** Headers and footers to begin with; setHeaderFooter changes them. */
  headerFooter: HeaderFooter | null;
  splitLines: boolean;
  onLayout?: (stats: PaginationStats) => void;
}

interface PaginationConfig {
  enabled: boolean;
  geometry: PageGeometry;
}

/** What a widget needs when it is drawn, which can change without the breaks
 *  changing: the headers and footers, and the number of pages. One object for
 *  the plugin's lifetime, updated in place, so a widget ProseMirror redraws on
 *  its own (a paragraph re-rendered while typing) is drawn complete. */
interface Live {
  headerFooter: HeaderFooter | null;
  pages: number;
  geometry: PageGeometry;
  /** Every section's page, the first being `geometry`. */
  sections: PageGeometry[];
  /** The section of each page, page 1 first. */
  pageSections: number[];
}

/** Where each section's text sits across the sheet when sections differ, or
 *  null when the whole document is one section and the sheet is its page. */
export function sheetLayout(sections: PageGeometry[]) {
  if (sections.length < 2 || sections.some((g) => g.pageWidth == null)) return null;
  const width = Math.max(...sections.map((g) => g.pageWidth!));
  return {
    width,
    columns: sections.map((g) => {
      const pageLeft = (width - g.pageWidth!) / 2;
      return {
        pageLeft,
        left: pageLeft + (g.marginLeft ?? 0),
        width: Math.max(1, g.pageWidth! - (g.marginLeft ?? 0) - (g.marginRight ?? 0)),
      };
    }),
  };
}

/** The pages as drawn in page view: each one's section and size, for the
 *  paper behind the text. Null in continuous view. */
export function pagesOf(state: EditorState): { sections: PageGeometry[]; pageSections: number[] } | null {
  const plugin = paginationKey.getState(state);
  if (!plugin?.enabled) return null;
  return { sections: plugin.live.sections, pageSections: plugin.live.pageSections };
}

interface PluginState extends PaginationConfig {
  breaks: PageBreak[];
  decorations: DecorationSet;
  live: Live;
}

type Meta = {
  breaks?: PageBreak[];
  config?: Partial<PaginationConfig>;
  headerFooter?: HeaderFooter | null;
};

export const paginationKey = new PluginKey<PluginState>("pagination");

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    pagination: {
      /** Page view on or off, and the sheet it measures against. */
      setPagination: (config: Partial<PaginationConfig>) => ReturnType;
      /** The headers and footers drawn on each page. */
      setHeaderFooter: (headerFooter: HeaderFooter | null) => ReturnType;
    };
  }
}

/** Whether page view is on. */
export function isPaginated(state: EditorState): boolean {
  return paginationKey.getState(state)?.enabled ?? false;
}

/** How many pages the document runs to, or null in continuous view. */
export function pageCount(state: EditorState): number | null {
  const plugin = paginationKey.getState(state);
  return plugin?.enabled ? plugin.breaks.length + 1 : null;
}

/** The page a document position is on, 1-based, or null in continuous view. */
export function pageAt(state: EditorState, pos: number): number | null {
  const plugin = paginationKey.getState(state);
  if (!plugin?.enabled) return null;
  let page = 1;
  for (const br of plugin.breaks) {
    if (br.pos <= pos) page = br.page;
    else break;
  }
  return page;
}

/** How far a header sits from the top edge of the page, or a footer from the
 *  bottom: half an inch, as in Word, closer when the margin is too small for
 *  that and a line of text. */
export function edgeOffset(margin: number) {
  return Math.min(48, Math.max(4, margin - 40));
}

/** Draws a widget: its height, the band between sheets, and the footer of the
 *  page above it and the header of the page below. */
function paint(el: HTMLElement, br: PageBreak, live: Live) {
  const { headerFooter: hf } = live;
  const geometry = live.sections[br.section] ?? live.geometry;
  const aboveGeometry = live.sections[live.pageSections[br.page - 2] ?? 0] ?? live.geometry;
  el.style.height = `${br.height}px`;
  // In print the widget starts the page after it, so with sections it must be
  // on that page's paper: a widget on no named page would get a page to itself.
  if (live.sections.length > 1) el.style.setProperty("page", `folium-s${br.section}`);
  else el.style.removeProperty("page");
  el.style.setProperty("--band-top", `${br.bandTop}px`);
  el.style.setProperty("--band-height", `${geometry.gap}px`);
  el.dataset.page = String(br.page);
  const layout = br.inline ? null : sheetLayout(live.sections);
  const key = hf ? `${br.page}|${live.pages}|${br.bandTop}|${br.section}|${layout?.width ?? 0}` : "";
  if (el.dataset.painted === key && el.dataset.hf === String(hfVersion(hf))) return;
  el.dataset.painted = key;
  el.dataset.hf = String(hfVersion(hf));
  el.replaceChildren();
  if (!hf) return;
  const total = String(live.pages);
  const above = br.page - 1;
  const footer = document.createElement("div");
  const footVariant = variantsFor(hf, above).footer;
  footer.className = "folium-hf folium-hf-footer";
  footer.dataset.hfVariant = footVariant;
  footer.dataset.hfPage = String(above);
  footer.style.top = `${br.bandTop - edgeOffset(aboveGeometry.marginBottom)}px`;
  place(footer, layout, live.pageSections[above - 1] ?? 0);
  footer.innerHTML = slotsHtml(hf[footVariant], formatPageNumber(hf.numbering.start + above - 1, hf.numbering.format), total);
  const header = document.createElement("div");
  const headVariant = variantsFor(hf, br.page).header;
  header.className = "folium-hf folium-hf-header";
  header.dataset.hfVariant = headVariant;
  header.dataset.hfPage = String(br.page);
  header.style.top = `${br.bandTop + aboveGeometry.gap + edgeOffset(geometry.marginTop)}px`;
  place(header, layout, br.section);
  header.innerHTML = slotsHtml(hf[headVariant], formatPageNumber(hf.numbering.start + br.page - 1, hf.numbering.format), total);
  el.append(footer, header);
}

/** Across the page: the text column of its section when sections differ (a
 *  widget between blocks spans the whole sheet), else the widget's own width. */
function place(el: HTMLElement, layout: ReturnType<typeof sheetLayout>, section: number) {
  const column = layout?.columns[section];
  if (!column) return;
  el.style.left = `${column.left}px`;
  el.style.right = "auto";
  el.style.width = `${column.width}px`;
}

/** A cheap identity for a header-footer value, so a widget knows whether it is
 *  drawn from the current one. */
const versions = new WeakMap<HeaderFooter, number>();
let nextVersion = 1;
function hfVersion(hf: HeaderFooter | null) {
  if (!hf) return 0;
  let v = versions.get(hf);
  if (!v) {
    v = nextVersion++;
    versions.set(hf, v);
  }
  return v;
}

function widget(br: PageBreak, live: Live) {
  return Decoration.widget(
    br.pos,
    () => {
      const el = document.createElement(br.inline ? "span" : "div");
      el.className = br.inline ? "folium-page-break folium-page-break-inline" : "folium-page-break";
      el.contentEditable = "false";
      el.setAttribute("aria-hidden", "true");
      if (br.collapse) el.style.setProperty("margin-top", `${-br.collapse}px`, "important");
      paint(el, br, live);
      return el;
    },
    {
      side: -1,
      ignoreSelection: true,
      // No height in the key: a widget that only changes height is resized in
      // place (syncWidgets) rather than drawn again.
      key: `pb-${br.page}-${br.pos}-${br.inline ? "i" : "b"}-${br.collapse}`,
      page: br.page,
      // Clicks and double-clicks on a header or footer are the editor's
      // business (opening it for editing), not ProseMirror's.
      stopEvent: (event: Event) => event.type === "dblclick",
    },
  );
}

function decorate(state: EditorState, breaks: PageBreak[], live: Live) {
  return DecorationSet.create(state.doc, breaks.map((br) => widget(br, live)));
}

/** Glyph box of a line (viewport) and the leading above and below it. */
type Line = { top: number; bottom: number; clientTop: number; half: number };

/** Line boxes of a textblock.
 *  Text rects cover the glyphs' inline boxes, which are shorter than the line
 *  box; `half` is half the leading, for the caller to add on each side. */
function lineBoxes(dom: HTMLElement): Line[] {
  // Text only: the range over the whole element would also return the box of
  // an inline page-break widget inside it, as if it were a very tall line.
  const rects: DOMRect[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if ((node.parentElement as HTMLElement | null)?.closest(".folium-page-break")) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) if (r.width > 0 && r.height > 0) rects.push(r);
  }
  rects.sort((a, b) => a.top - b.top);
  const lineHeight = parseFloat(getComputedStyle(dom).lineHeight);
  const lines: Line[] = [];
  for (const r of rects) {
    const last = lines[lines.length - 1];
    if (last && r.top < last.bottom - 2) {
      last.bottom = Math.max(last.bottom, r.bottom);
      continue;
    }
    lines.push({ top: r.top, bottom: r.bottom, clientTop: r.top, half: 0 });
  }
  if (Number.isFinite(lineHeight)) {
    for (const line of lines) line.half = Math.max(0, (lineHeight - (line.bottom - line.top)) / 2);
  }
  return lines;
}

type Leaf = {
  pos: number;
  size: number;
  text: boolean;
  heading: boolean;
  /** A page break or a section break: the next block starts a page. */
  manual: boolean;
  /** A section break: the next page is in the next section. */
  section: boolean;
  dom: HTMLElement;
};

/** The blocks a page break may fall between: textblocks and atoms, plus
 *  tables whole. Lists and blockquotes are descended into. */
function leaves(view: EditorView): Leaf[] {
  const out: Leaf[] = [];
  view.state.doc.descendants((node, pos) => {
    if (!node.isBlock) return false;
    const whole = node.isTextblock || node.isAtom || node.type.name === "table" || node.type.name === "codeBlock";
    if (!whole) return true;
    const dom = view.nodeDOM(pos);
    if (dom instanceof HTMLElement) {
      out.push({
        pos,
        size: node.nodeSize,
        text: node.isTextblock && node.type.name !== "codeBlock",
        heading: node.type.name === "heading",
        manual: node.type.name === "pageBreak" || node.type.name === "sectionBreak",
        section: node.type.name === "sectionBreak",
        dom,
      });
    }
    return false;
  });
  return out;
}

/** Document position at the start of the line whose box starts at clientTop.
 *  A binary search over the characters' rects rather than posAtCoords, which
 *  hit-tests and so only works for points inside the viewport. */
function lineStart(view: EditorView, dom: HTMLElement, clientTop: number): number | null {
  const walker = document.createTreeWalker(dom, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const topOf = (node: Text, offset: number) => {
    range.setStart(node, offset);
    range.setEnd(node, offset + 1);
    const rects = range.getClientRects();
    return rects.length ? rects[rects.length - 1].top : -Infinity;
  };
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const length = node.data.length;
    if (!length || topOf(node, length - 1) < clientTop - 1) continue;
    let lo = 0;
    let hi = length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (topOf(node, mid) >= clientTop - 1) hi = mid;
      else lo = mid + 1;
    }
    return view.posAtDOM(node, lo);
  }
  return null;
}

/** Converts a viewport y to natural coordinates: where it would be with no
 *  page breaks. Every widget wholly above the point pushed it down by its
 *  height, and nothing else did — block breaks keep the next block's top
 *  margin (the widget is shortened by it instead of the margin being dropped),
 *  so the shift is exactly the sum of the heights. */
function naturaliser(root: HTMLElement) {
  const origin = root.getBoundingClientRect().top;
  const widgets = [...root.querySelectorAll<HTMLElement>(".folium-page-break")].map((el) => {
    const r = el.getBoundingClientRect();
    return { bottom: r.bottom, height: r.height };
  });
  return (y: number) => {
    let shift = 0;
    for (const w of widgets) {
      if (w.bottom <= y + 0.5) shift += w.height;
      else break;
    }
    return y - origin - shift;
  };
}

/** A block break goes before the outermost node that the leaf starts — before
 *  a list rather than inside its first item, so a bullet never sits on the
 *  page above its text, and never as a first child, which would change which
 *  CSS margins apply. Returns the position and the margin collapse there. */
function hoist(view: EditorView, pos: number): { pos: number; collapse: number } {
  const $pos = view.state.doc.resolve(pos);
  let depth = $pos.depth;
  while (depth > 0 && $pos.index(depth) === 0) depth -= 1;
  const at = depth === $pos.depth ? pos : $pos.before(depth + 1);
  const $at = view.state.doc.resolve(at);
  const before = $at.nodeBefore ? view.nodeDOM(at - $at.nodeBefore.nodeSize) : null;
  const after = view.nodeDOM(at);
  const mb = before instanceof HTMLElement ? parseFloat(getComputedStyle(before).marginBottom) || 0 : 0;
  const mt = after instanceof HTMLElement ? parseFloat(getComputedStyle(after).marginTop) || 0 : 0;
  return { pos: at, collapse: mb > 0 && mt > 0 ? Math.min(mb, mt) : 0 };
}

/** `limit`: stop measuring below this viewport y and keep the old breaks
 *  from there on (renumbered); used while typing, when only what is on screen
 *  must be right this frame. */
/** Every section's page, the first being `base`, the others read from the
 *  section breaks in the document. */
export function sectionGeometries(doc: EditorView["state"]["doc"], base: PageGeometry): PageGeometry[] {
  const out = [base];
  doc.forEach((node) => {
    if (node.type.name === "sectionBreak") {
      out.push({ ...geometryOfSection(node.attrs as SectionSetup), gap: base.gap });
    }
  });
  return out;
}

export function measure(
  view: EditorView,
  options: PageGeometry & { splitLines: boolean },
  limit?: { y: number; previous: PageBreak[] },
): { breaks: PageBreak[]; tail: number | null } {
  const sections = sectionGeometries(view.state.doc, options);
  // The section the current page belongs to, and how many section breaks have
  // been passed: the section the next forced page starts.
  let current = 0;
  let seen = 0;
  const contentOf = (g: PageGeometry) => g.pageHeight - g.marginTop - g.marginBottom;
  let content = contentOf(sections[0]);
  const root = view.dom as HTMLElement;
  const natural = naturaliser(root);
  const breaks: PageBreak[] = [];
  let pageStart = 0; // natural y where the current page's content begins
  let page = 1;
  // `used`: how far down the page the content runs before the break.
  // `lead`: space between the break and the next content (a block's top
  // margin), which stays visible at the top of the new page. `section`: the
  // section of the new page, which can have other paper and margins.
  const push = (pos: number, used: number, nextStart: number, inline: boolean, lead = 0, section = current) => {
    page += 1;
    const here = sections[current];
    const next = sections[section];
    const height = Math.max(0, content - used) + here.marginBottom + here.gap + next.marginTop - lead;
    const where = inline ? { pos, collapse: 0 } : hoist(view, pos);
    breaks.push({
      ...where,
      inline,
      page,
      height,
      bandTop: height - next.marginTop - here.gap + lead,
      section,
    });
    pageStart = nextStart - lead;
    current = section;
    content = contentOf(next);
  };

  let prevBottom = 0;
  // The previous leaf, if it was a heading: a heading keeps with the block
  // after it, so a break that would strand it moves above it.
  let heading: { pos: number; top: number; before: number } | null = null;
  // Set by a manual page break: the next block starts a new page.
  let forced = false;
  for (const leaf of leaves(view)) {
    const rect = leaf.dom.getBoundingClientRect();
    if (limit && rect.top > limit.y && leaf.pos > (breaks.at(-1)?.pos ?? 0)) {
      for (const old of limit.previous) {
        if (old.pos < leaf.pos) continue;
        page += 1;
        breaks.push({ ...old, page });
      }
      return { breaks, tail: null };
    }
    const top = natural(rect.top);
    const bottom = natural(rect.bottom);
    if (forced) {
      // The block after a manual break starts a page, whatever room is left:
      // after a section break, a page of the next section.
      forced = false;
      if (prevBottom >= pageStart) {
        push(leaf.pos, prevBottom - pageStart, top, false, Math.max(0, top - prevBottom), seen);
      }
    }
    if (bottom - pageStart > content) {
      // Split a paragraph at the lines that cross page ends; false if not
      // even two lines fit where it starts.
      const split = () => {
        if (!options.splitLines || !leaf.text) return false;
        // Naturalise the glyph box, then add the leading: the leading's top
        // edge touches a widget above it, and rounding could put it on the
        // wrong side of one.
        const lines = lineBoxes(leaf.dom).map((l) => ({
          ...l,
          top: natural(l.top) - l.half,
          bottom: natural(l.bottom) + l.half,
        }));
        let any = false;
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].bottom - pageStart <= content) continue;
          // Widow and orphan control, two lines each, as Word and CSS default
          // to: never leave one line behind, never carry one line over.
          let at = i;
          if (at === lines.length - 1 && at >= 2) at -= 1;
          if (at < 2) return any; // too little fits: the caller moves the block
          const pos = lineStart(view, leaf.dom, lines[at].clientTop);
          if (pos == null || pos <= leaf.pos + 1 || pos >= leaf.pos + leaf.size - 1) return any;
          push(pos, lines[at].top - pageStart, lines[at].top, true);
          any = true;
          i = at;
        }
        return any;
      };
      if (!split()) {
        if (heading && heading.top > pageStart && heading.before > pageStart) {
          push(heading.pos, heading.before - pageStart, heading.top, false, Math.max(0, heading.top - heading.before));
        } else if (top > pageStart && prevBottom > pageStart) {
          // The block keeps its top margin at the top of the new page.
          push(leaf.pos, prevBottom - pageStart, top, false, Math.max(0, top - prevBottom));
        }
        // Taller than a page by itself: split it again from its new page.
        if (bottom - pageStart > content) split();
      }
    }
    heading = leaf.heading ? { pos: leaf.pos, top, before: prevBottom } : null;
    prevBottom = Math.max(prevBottom, bottom);
    if (leaf.manual) forced = true;
    if (leaf.section) seen += 1;
  }
  // A manual break with nothing after it still starts a page, an empty one.
  if (forced) push(view.state.doc.content.size, prevBottom - pageStart, prevBottom, false, 0, seen);
  // How much of the last page is left, so the sheet can be drawn to its foot.
  return { breaks, tail: Math.max(0, content - (prevBottom - pageStart)) };
}

/** Same breaks in the same places, heights aside. */
function samePlaces(a: PageBreak[], b: PageBreak[]) {
  return (
    a.length === b.length &&
    a.every((x, i) => x.pos === b[i].pos && x.inline === b[i].inline && x.collapse === b[i].collapse && x.page === b[i].page)
  );
}

function sameHeights(a: PageBreak[], b: PageBreak[]) {
  return a.every((x, i) => Math.abs(x.height - b[i].height) < 0.5);
}

/** Brings the drawn widgets up to date with `breaks` and the live config.
 *  Widgets keep their DOM across a height change (their key leaves height
 *  out), and across a change of headers or page count, so this is what makes
 *  them right. */
function syncWidgets(root: HTMLElement, breaks: PageBreak[], live: Live) {
  const byPage = new Map(breaks.map((br) => [String(br.page), br]));
  for (const el of root.querySelectorAll<HTMLElement>(".folium-page-break")) {
    const br = byPage.get(el.dataset.page ?? "");
    if (br) paint(el, br, live);
  }
}

export const Pagination = Extension.create<PaginationOptions>({
  name: "pagination",

  addOptions() {
    return {
      enabled: true,
      headerFooter: null,
      pageHeight: 11.69 * 96,
      marginTop: 96,
      marginBottom: 96,
      gap: 24,
      splitLines: true,
      onLayout: undefined,
    };
  },

  addCommands() {
    return {
      setPagination:
        (config) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(paginationKey, { config } satisfies Meta).setMeta("addToHistory", false));
          return true;
        },
      setHeaderFooter:
        (headerFooter) =>
        ({ tr, dispatch }) => {
          if (dispatch) dispatch(tr.setMeta(paginationKey, { headerFooter } satisfies Meta).setMeta("addToHistory", false));
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin<PluginState>({
        key: paginationKey,
        state: {
          init: () => {
            const geometry = {
              pageHeight: options.pageHeight,
              marginTop: options.marginTop,
              marginBottom: options.marginBottom,
              gap: options.gap,
            };
            return {
              enabled: options.enabled,
              geometry,
              breaks: [],
              decorations: DecorationSet.empty,
              live: { headerFooter: options.headerFooter, pages: 1, geometry, sections: [geometry], pageSections: [0] },
            };
          },
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(paginationKey) as Meta | undefined;
            if (meta?.config) {
              // A new sheet or a change of view: start again from no breaks.
              const geometry = meta.config.geometry ?? value.geometry;
              value.live.geometry = geometry;
              value.live.pages = 1;
              value.live.sections = [geometry];
              value.live.pageSections = [0];
              return {
                enabled: meta.config.enabled ?? value.enabled,
                geometry,
                breaks: [],
                decorations: DecorationSet.empty,
                live: value.live,
              };
            }
            if (meta && "headerFooter" in meta) {
              // Drawn in the margins, so nothing moves: the widgets are
              // repainted (view update) and the breaks stay.
              value.live.headerFooter = meta.headerFooter ?? null;
              return { ...value };
            }
            if (meta?.breaks) {
              if (!value.enabled) return value;
              value.live.pages = meta.breaks.length + 1;
              value.live.sections = sectionGeometries(state.doc, value.geometry);
              value.live.pageSections = [0, ...meta.breaks.map((br) => br.section)];
              return { ...value, breaks: meta.breaks, decorations: decorate(state, meta.breaks, value.live) };
            }
            if (!tr.docChanged) return value;
            // Until the next measurement, keep the old breaks where the edit moved them.
            const breaks = value.breaks.map((br) => ({ ...br, pos: tr.mapping.map(br.pos, -1) }));
            let decorations = value.decorations.map(tr.mapping, tr.doc);
            // Mapping drops a widget whose neighbour was replaced (a section
            // break given a new setup, say). Drawn again from the breaks then,
            // or the page would lose its edge until the breaks next moved.
            if (decorations.find().length !== breaks.length) decorations = decorate(state, breaks, value.live);
            return { ...value, breaks, decorations };
          },
        },
        props: {
          decorations: (state) => paginationKey.getState(state)?.decorations,
        },
        view: (view) => {
          const root = view.dom as HTMLElement;
          let frame = 0;
          let idle = 0;
          let lastHeight = -1;
          // Applying new breaks moves text, so a run that changed anything is
          // followed by a confirming run; a few in a row means it is not
          // converging and it stops until the next edit.
          let passes = 0;
          const plugin = () => paginationKey.getState(view.state)!;
          const run = (force: boolean) => {
            frame = 0;
            const { enabled, geometry, breaks: current, live } = plugin();
            if (!enabled) return;
            live.sections = sectionGeometries(view.state.doc, geometry);
            // Fast path, most keystrokes: the document is as tall as it was,
            // so no line was added or lost anywhere and the mapped breaks are
            // still right. A full pass follows once typing pauses anyway, for
            // the rare edit that changes layout without changing height.
            const height = root.getBoundingClientRect().height;
            if (!force && height === lastHeight) {
              clearTimeout(idle);
              idle = window.setTimeout(() => run(true), 300);
              return;
            }
            const started = performance.now();
            // While typing, measure down to a page below the viewport; the
            // rest follows when typing pauses.
            const { breaks, tail } = measure(
              view,
              { ...geometry, splitLines: options.splitLines },
              force ? undefined : { y: window.innerHeight + geometry.pageHeight, previous: current },
            );
            if (!force) {
              clearTimeout(idle);
              idle = window.setTimeout(() => run(true), 300);
            }
            const measureMs = performance.now() - started;
            let dispatchMs = 0;
            if (samePlaces(breaks, current)) {
              if (!sameHeights(breaks, current)) {
                // Only heights moved: resize the widgets where they stand.
                current.forEach((br, i) => {
                  br.height = breaks[i].height;
                  br.bandTop = breaks[i].bandTop;
                });
                syncWidgets(root, current, plugin().live);
                passes += 1;
                if (passes < 3) schedule(force);
              } else {
                passes = 0;
              }
            } else {
              const t = performance.now();
              view.dispatch(view.state.tr.setMeta(paginationKey, { breaks } satisfies Meta).setMeta("addToHistory", false));
              syncWidgets(root, breaks, plugin().live);
              dispatchMs = performance.now() - t;
              passes += 1;
              if (passes < 3) schedule(force);
            }
            if (tail != null) root.style.paddingBottom = `${tail}px`;
            lastHeight = root.getBoundingClientRect().height;
            options.onLayout?.({ pages: breaks.length + 1, measureMs, dispatchMs, breaks });
          };
          const schedule = (force = false) => {
            if (!frame) frame = requestAnimationFrame(() => run(force));
          };
          const full = () => schedule(true);
          schedule(true);
          window.addEventListener("resize", full);
          // Web fonts change line wrapping when they arrive.
          void document.fonts?.ready.then(full);
          return {
            update: (_view, prevState) => {
              const before = paginationKey.getState(prevState);
              const now = plugin();
              if (before !== now && before?.breaks === now.breaks && before?.enabled === now.enabled && before?.geometry === now.geometry) {
                // Only the headers and footers changed.
                syncWidgets(root, now.breaks, now.live);
              }
              if (before?.enabled !== now.enabled || before?.geometry !== now.geometry) {
                passes = 0;
                lastHeight = -1;
                if (!now.enabled) root.style.paddingBottom = "";
                else full();
                return;
              }
              if (!prevState.doc.eq(view.state.doc)) {
                passes = 0;
                schedule();
              }
            },
            destroy: () => {
              cancelAnimationFrame(frame);
              clearTimeout(idle);
              window.removeEventListener("resize", full);
              root.style.paddingBottom = "";
            },
          };
        },
      }),
    ];
  },
});
