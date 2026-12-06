"""Turn a Folium document back into a .docx file (#68).

The reverse of `docx_import.py`, and deliberately built to match its scope
rather than invent new capability on the way out: a flat list stays flat, a
footnote that import turned into bracketed text (` [1: Smith, 2019.]` --
there is no footnote node yet; #77) is turned back into a real
`<w:footnoteReference>` by recognising that exact shape, and a custom
paragraph style someone actually defined is written out as a real Word style
rather than silently becoming Normal again.

Suggestions (#63's `suggestionInsert` / `suggestionDelete` / `suggestionFormat`
marks, already the document's only representation of "suggest" mode -- there
is no separate table) become real Word tracked changes: `<w:ins>` / `<w:del>`
wrapping the run, or an `<w:rPrChange>` recording the formatting it is
suggested *away from*. Word opens these exactly as "Track Changes" edits by
`authorName`, reviewable and rejectable there too.

Pure and synchronous: no database, no network, no attachment storage. `images`
is a plain `dict[src, bytes]` the caller has already resolved -- the same
layering `docx_import.py` uses, the other way around. A `src` this module
cannot find bytes for is a dropped image, not a crash: a document someone can
still open and read beats a 500.

Scope cuts, named rather than discovered by someone opening the file:

* Lists are flat on the way out because they are flat on the way in -- see
  `docx_import.py`. A nested list in a future editor feature would need a
  matching change here, not a surprise.
* `numbered` headings (Folium's own auto-numbered outline, #60) export as
  plain Word heading styles, not live Word multilevel numbering -- the text
  reads right, Word just will not renumber them itself if you reorder
  sections. Building Word's numbering.xml for a feature nothing here reads
  back is a lot of machinery for a cosmetic difference.
* `HeaderFooter.different_odd_even` is read by the editor and by
  `docx_import.py`, but not written here: python-docx has no public API for
  the even-page header/footer part, and hand-rolling the extra relationship,
  content-type and settings.xml flag it needs is disproportionate for a
  setting `docx_fidelity.py` does not even track. `different_first` *is*
  exported -- `python-docx` supports it directly.
* A single, global section is the common case and gets full header/footer and
  page-setup treatment; a `sectionBreak` node starts a real additional Word
  section with its own size/orientation/margins, inheriting the same
  header/footer as the one before it (Folium has one header/footer for the
  whole document, not one per section).
* Marks and nodes the current editor can produce but that neither
  `docx_import.py` emits nor this issue's plan names -- `highlight`,
  `subscript`, `superscript`, `textStyle` (font/colour), `bookmark`,
  `taskList`/`taskItem`, `codeBlock`, `caption`, `tableOfContents`,
  `listOfCaptions` -- come out as their plain text, which is always a safe
  fallback (never a crash), rather than custom OOXML for a feature this issue
  does not ask for and the round-trip fixture set does not exercise.
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from io import BytesIO
from typing import Any

import docx
from docx.document import Document as DocxDocument
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.image.image import Image as DocxImage
from docx.opc.constants import CONTENT_TYPE as CT
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.packuri import PackURI
from docx.opc.part import Part
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from docx.styles.style import BaseStyle
from docx.text.paragraph import Paragraph as DocxParagraph
from lxml import etree

from app.schemas.page_setup import HeaderFooter, Inline, PageSetup, Slots
from app.schemas.styles import StyleDef

# The built-in Word style each of Folium's own built-in style ids maps to.
# Anything else is a genuinely custom style, created fresh in the exported
# file (see `_word_style`).
_BUILTIN_WORD_STYLE = {
    "normal": "Normal",
    "title": "Title",
    "subtitle": "Subtitle",
    "heading1": "Heading 1",
    "heading2": "Heading 2",
    "heading3": "Heading 3",
    "caption": "Caption",
}

_ALIGN = {
    "left": WD_ALIGN_PARAGRAPH.LEFT,
    "center": WD_ALIGN_PARAGRAPH.CENTER,
    "right": WD_ALIGN_PARAGRAPH.RIGHT,
    "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
}

# The exact shape `docx_import.py`'s `_consume_run` produces for a footnote
# reference it could not keep as a real node: a single, otherwise-plain text
# node holding " [N: text]" or " [N]" and nothing else. Recognising it here is
# what lets a footnote survive an import-then-export round trip at all.
_FOOTNOTE_TEXT = re.compile(r"^ ?\[(\d+)(?::\s(.*))?\]$")

MAX_CONTENT_WIDTH_IN = 6.5  # Letter/A4 minus 1in margins either side -- a sane cap when nothing more specific is known.

logger = logging.getLogger(__name__)


@dataclass
class _Ctx:
    images: dict[str, bytes]
    doc: DocxDocument
    styles: dict[str, BaseStyle] = field(default_factory=dict)
    footnotes: list[tuple[int, str]] = field(default_factory=list)
    _next_footnote_id: int = 1
    _next_change_id: int = 1

    def footnote_id(self) -> int:
        n = self._next_footnote_id
        self._next_footnote_id += 1
        return n

    def change_id(self) -> int:
        n = self._next_change_id
        self._next_change_id += 1
        return n


def export_docx(
    content: dict[str, Any],
    *,
    styles: dict[str, StyleDef],
    page_setup: PageSetup | None,
    images: dict[str, bytes],
) -> bytes:
    """Build a .docx from a document's TipTap content, styles and page setup.

    `styles` is the *merged* set (see `app.schemas.styles.merged_with_defaults`)
    -- every built-in id must be present, since a paragraph with no `styleId`
    still resolves to one of them.
    """
    doc = docx.Document()
    ctx = _Ctx(images=dict(images), doc=doc)

    _write_styles(doc, styles, ctx)
    _apply_section_setup(doc.sections[0], page_setup)
    if page_setup and page_setup.header_footer:
        _write_header_footer(doc, page_setup.header_footer, ctx)

    blocks = content.get("content") or []
    _write_blocks(doc, blocks, ctx)

    _flush_footnotes(ctx)

    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()


# ------------------------------------------------------------------ styles


def _word_style(style_id: str, styles: dict[str, StyleDef], ctx: _Ctx) -> BaseStyle | None:
    if style_id in ctx.styles:
        return ctx.styles[style_id]

    builtin_name = _BUILTIN_WORD_STYLE.get(style_id)
    style_def = styles.get(style_id)
    if style_def is None and builtin_name is None:
        return None  # An unknown styleId: let the paragraph fall back to Word's own Normal.

    if builtin_name is not None:
        word_style = ctx.doc.styles[builtin_name]
    else:
        assert style_def is not None
        word_style = ctx.doc.styles.add_style(style_def.name, WD_STYLE_TYPE.PARAGRAPH)

    ctx.styles[style_id] = word_style  # set before recursing: a style based on itself can't loop forever

    if style_def is not None:
        if style_def.based_on and style_def.based_on != style_id:
            base = _word_style(style_def.based_on, styles, ctx)
            if base is not None:
                word_style.base_style = base
        _apply_style_properties(word_style, style_def)

    return word_style


def _write_styles(doc: DocxDocument, styles: dict[str, StyleDef], ctx: _Ctx) -> None:
    for style_id in styles:
        _word_style(style_id, styles, ctx)


def _apply_style_properties(word_style: BaseStyle, style_def: StyleDef) -> None:
    font = word_style.font
    if style_def.font_family is not None:
        font.name = style_def.font_family
    if style_def.font_size is not None:
        font.size = Pt(style_def.font_size)
    if style_def.font_weight is not None:
        font.bold = style_def.font_weight >= 600
    if style_def.color is not None:
        font.color.rgb = RGBColor.from_string(style_def.color.removeprefix("#").upper())
    if style_def.italic is not None:
        font.italic = style_def.italic
    if style_def.underline is not None:
        font.underline = style_def.underline

    fmt = word_style.paragraph_format
    if style_def.space_before is not None:
        fmt.space_before = Pt(style_def.space_before)
    if style_def.space_after is not None:
        fmt.space_after = Pt(style_def.space_after)
    if style_def.line_height is not None:
        fmt.line_spacing = style_def.line_height
    if style_def.keep_with_next is not None:
        fmt.keep_with_next = style_def.keep_with_next
    if style_def.page_break_before is not None:
        fmt.page_break_before = style_def.page_break_before
    # `numbered` (live outline numbering) is a deliberate scope cut -- see the
    # module docstring.


# -------------------------------------------------------------- page setup

_PAGE_SIZE_IN = {
    "a4": (8.27, 11.69),
    "letter": (8.5, 11.0),
    "legal": (8.5, 14.0),
}


def _apply_section_setup(section, setup: PageSetup | Any | None) -> None:
    """`setup` is either a `PageSetup` (the document's own) or a
    `SectionSetup`-shaped object from a `sectionBreak` node's attrs -- both
    expose `.size`, `.orientation` and `.margins` the same way."""
    if setup is None:
        return
    width_in, height_in = _PAGE_SIZE_IN.get(setup.size, _PAGE_SIZE_IN["a4"])
    if setup.orientation == "landscape":
        width_in, height_in = height_in, width_in
    # Explicit either way: `add_section` copies the previous section's sectPr,
    # landscape included, so a later portrait section would otherwise inherit
    # a stale landscape flag alongside its correctly-swapped dimensions.
    section.orientation = WD_ORIENT.LANDSCAPE if setup.orientation == "landscape" else WD_ORIENT.PORTRAIT
    section.page_width = Inches(width_in)
    section.page_height = Inches(height_in)
    section.left_margin = Inches(setup.margins.left)
    section.right_margin = Inches(setup.margins.right)
    section.top_margin = Inches(setup.margins.top)
    section.bottom_margin = Inches(setup.margins.bottom)


def _content_width_in(section) -> float:
    try:
        return max(0.5, (section.page_width - section.left_margin - section.right_margin).inches)
    except (TypeError, ValueError):
        return MAX_CONTENT_WIDTH_IN


# ---------------------------------------------------------------- bodies


def _write_blocks(parent: DocxDocument | Any, blocks: list[dict[str, Any]], ctx: _Ctx) -> None:
    for node in blocks:
        _write_block(parent, node, ctx)


def _write_block(parent, node: dict[str, Any], ctx: _Ctx) -> None:
    kind = node.get("type")
    if kind == "paragraph":
        _write_paragraph(parent, node, ctx)
    elif kind == "heading":
        _write_paragraph(parent, node, ctx, is_heading=True)
    elif kind in ("bulletList", "orderedList"):
        _write_list(parent, node, ctx, ordered=(kind == "orderedList"))
    elif kind == "blockquote":
        for child in node.get("content") or []:
            _write_paragraph(parent, child, ctx, style_override="Quote")
    elif kind == "table":
        _write_table(parent, node, ctx)
    elif kind == "image":
        # A standalone image is its own block-level node (matching
        # `docx_import.py`'s `_build_body`, which appends an image segment to
        # `content` directly rather than wrapping it in a paragraph) --
        # distinct from an inline image inside running text, which
        # `_write_inline` handles.
        _write_image(parent, node, ctx)
    elif kind == "pageBreak":
        p = parent.add_paragraph()
        p.add_run().add_break(WD_BREAK.PAGE)
    elif kind == "horizontalRule":
        p = parent.add_paragraph()
        _add_bottom_border(p)
    elif kind == "sectionBreak" and isinstance(parent, DocxDocument):
        section = parent.add_section(WD_SECTION.NEW_PAGE)
        attrs = node.get("attrs") or {}
        _apply_section_setup(section, _SectionAttrs(attrs))
    elif kind in ("taskList",):
        for item in node.get("content") or []:
            _write_task_item(parent, item, ctx)
    else:
        # caption, tableOfContents, listOfCaptions, codeBlock, an unknown
        # future node: plain text is always safe, matching the module's
        # scope cut for node types this issue does not name.
        text = _plain_text(node)
        if text:
            parent.add_paragraph(text)


@dataclass
class _SectionAttrs:
    """Adapts a `sectionBreak` node's raw attrs dict to the same `.size` /
    `.orientation` / `.margins` shape `_apply_section_setup` expects from a
    `PageSetup`, without needing a `PageMargins` instance just to read four
    numbers back out."""

    _attrs: dict[str, Any]

    @property
    def size(self) -> str:
        return self._attrs.get("size") or "a4"

    @property
    def orientation(self) -> str:
        return self._attrs.get("orientation") or "portrait"

    @property
    def margins(self):
        m = self._attrs.get("margins") or {}
        return _Margins(m)


@dataclass
class _Margins:
    _m: dict[str, Any]

    @property
    def left(self) -> float:
        return self._m.get("left", 1.0)

    @property
    def right(self) -> float:
        return self._m.get("right", 1.0)

    @property
    def top(self) -> float:
        return self._m.get("top", 1.0)

    @property
    def bottom(self) -> float:
        return self._m.get("bottom", 1.0)


def _add_bottom_border(paragraph: DocxParagraph) -> None:
    p_pr = paragraph._p.get_or_add_pPr()
    borders = etree.SubElement(p_pr, qn("w:pBdr"))
    bottom = etree.SubElement(borders, qn("w:bottom"))
    bottom.set(qn("w:val"), "single")
    bottom.set(qn("w:sz"), "6")
    bottom.set(qn("w:space"), "1")
    bottom.set(qn("w:color"), "999999")


def _write_task_item(parent, node: dict[str, Any], ctx: _Ctx) -> None:
    checked = bool((node.get("attrs") or {}).get("checked"))
    box = "☑ " if checked else "☐ "
    for child in node.get("content") or []:
        if child.get("type") == "paragraph":
            p = parent.add_paragraph()
            p.add_run(box)
            _write_inline(p, child.get("content") or [], ctx)
        else:
            _write_block(parent, child, ctx)


def _plain_text(node: dict[str, Any]) -> str:
    if node.get("type") == "text":
        return node.get("text", "")
    return "".join(_plain_text(c) for c in node.get("content") or [])


# ------------------------------------------------------------- paragraphs


def _style_id_of(node: dict[str, Any]) -> str:
    attrs = node.get("attrs") or {}
    own = attrs.get("styleId")
    if own:
        return str(own)
    if node.get("type") == "heading":
        return f"heading{attrs.get('level', 1)}"
    return "normal"


def _write_paragraph(
    parent,
    node: dict[str, Any],
    ctx: _Ctx,
    *,
    is_heading: bool = False,
    style_override: str | None = None,
) -> None:
    p = parent.add_paragraph()

    if style_override is not None:
        p.style = ctx.doc.styles[style_override]
    else:
        word_style = ctx.styles.get(_style_id_of(node))
        if word_style is not None:
            p.style = word_style

    align = (node.get("attrs") or {}).get("textAlign")
    if align in _ALIGN:
        p.alignment = _ALIGN[align]

    _write_inline(p, node.get("content") or [], ctx)


# ------------------------------------------------------------------ lists


def _write_list(parent, node: dict[str, Any], ctx: _Ctx, *, ordered: bool) -> None:
    style_name = "List Number" if ordered else "List Bullet"
    style = ctx.doc.styles[style_name]
    for item in node.get("content") or []:
        for child in item.get("content") or []:
            if child.get("type") == "paragraph":
                p = parent.add_paragraph()
                p.style = style
                _write_inline(p, child.get("content") or [], ctx)
            else:
                _write_block(parent, child, ctx)


# ----------------------------------------------------------------- tables


def _write_table(parent, node: dict[str, Any], ctx: _Ctx) -> None:
    rows_in = node.get("content") or []
    if not rows_in:
        return
    n_cols = max(len(r.get("content") or []) for r in rows_in)
    table = ctx.doc.add_table(rows=0, cols=n_cols)
    table.style = ctx.doc.styles["Table Grid"]

    for row_in in rows_in:
        row = table.add_row()
        cells_in = row_in.get("content") or []
        is_header = bool(cells_in) and cells_in[0].get("type") == "tableHeader"
        if is_header:
            _mark_header_row(row)
        for cell, cell_in in zip(row.cells, cells_in, strict=False):
            # A fresh cell already has one empty paragraph; writing blocks
            # into it directly would leave that stray paragraph in front of
            # them, so the first paragraph is reused instead of added anew.
            cell_blocks = cell_in.get("content") or []
            first = True
            for block in cell_blocks:
                if first and block.get("type") == "paragraph":
                    align = (block.get("attrs") or {}).get("textAlign")
                    if align in _ALIGN:
                        cell.paragraphs[0].alignment = _ALIGN[align]
                    _write_inline(cell.paragraphs[0], block.get("content") or [], ctx)
                else:
                    _write_block(cell, block, ctx)
                first = False


def _mark_header_row(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    etree.SubElement(tr_pr, qn("w:tblHeader"))


# ----------------------------------------------------------------- images


def _write_image(parent, node: dict[str, Any], ctx: _Ctx) -> None:
    attrs = node.get("attrs") or {}
    src = attrs.get("src")
    data = ctx.images.get(src) if src else None
    if not data:
        return  # Dropped, not fatal -- the src may point at an attachment this caller never resolved.

    p = parent.add_paragraph()
    run = p.add_run()

    width = None
    try:
        native = DocxImage.from_blob(data)
        content_width = _content_width_in(ctx.doc.sections[-1])
        if native.width.inches > content_width:
            width = Inches(content_width)
    except Exception:  # noqa: BLE001 -- an image python-docx can't parse at all still shouldn't crash the export
        width = None

    try:
        run.add_picture(BytesIO(data), width=width)
    except Exception as exc:  # noqa: BLE001 -- same: a genuinely unreadable image is dropped, not fatal
        logger.info("docx export: an image could not be embedded (%s)", exc)


# -------------------------------------------------------------- inline runs


def _write_inline(paragraph: DocxParagraph, nodes: list[dict[str, Any]], ctx: _Ctx) -> None:
    for node in nodes:
        kind = node.get("type")
        if kind == "text":
            _write_text_node(paragraph, node, ctx)
        elif kind == "image":
            _write_image(paragraph, node, ctx)
        elif kind == "hardBreak":
            paragraph.add_run().add_break()
        else:
            text = _plain_text(node)
            if text:
                paragraph.add_run(text)


def _marks_of(node: dict[str, Any]) -> list[dict[str, Any]]:
    marks = node.get("marks")
    return [m for m in marks if isinstance(m, dict)] if isinstance(marks, list) else []


def _mark(marks: list[dict[str, Any]], mark_type: str) -> dict[str, Any] | None:
    for m in marks:
        if m.get("type") == mark_type:
            return m
    return None


def _write_text_node(paragraph: DocxParagraph, node: dict[str, Any], ctx: _Ctx) -> None:
    text = node.get("text", "")
    if text == "":
        return
    marks = _marks_of(node)

    # A footnote import turned into bracketed text, found by shape: see the
    # module docstring. Only when it is the *entire* text of this node --
    # `docx_import.py` always isolates it into its own node -- so ordinary
    # text that merely contains brackets is never mistaken for one.
    footnote_match = _FOOTNOTE_TEXT.match(text) if not marks else None
    if footnote_match:
        _add_footnote_reference(paragraph, footnote_match.group(2) or "", ctx)
        return

    delete = _mark(marks, "suggestionDelete")
    insert = _mark(marks, "suggestionInsert")
    fmt = _mark(marks, "suggestionFormat")
    link = _mark(marks, "link")

    # A real hyperlink: `<w:hyperlink r:id="...">` wrapping the run, where the
    # id points at an external-URL relationship on the paragraph's part --
    # the same recipe `docx_fidelity.py`'s test-fixture generator uses to
    # *write* one, since python-docx (unlike for reading, since 1.2) still has
    # no helper for this. A `rStyle=Hyperlink` on a bare run, the simpler
    # thing to reach for, would look right on screen but leaves the run
    # outside any `<w:hyperlink>` element at all -- invisible to Word's own
    # "is this a hyperlink" check, and to `docx_fidelity.inventory()`'s.
    href = (link.get("attrs") or {}).get("href") if link else None
    container = paragraph._p
    if href:
        r_id = paragraph.part.relate_to(href, RT.HYPERLINK, is_external=True)
        container = etree.SubElement(paragraph._p, qn("w:hyperlink"))
        container.set(qn("r:id"), r_id)

    run_el = etree.SubElement(container, qn("w:r"))
    r_pr = etree.SubElement(run_el, qn("w:rPr"))
    _apply_run_marks(r_pr, marks)

    if fmt is not None:
        _apply_format_change(r_pr, fmt, marks, ctx)

    text_el = etree.SubElement(run_el, qn("w:delText" if delete else "w:t"))
    text_el.set(qn("xml:space"), "preserve")
    text_el.text = text

    # What gets wrapped in `w:ins`/`w:del` is the *whole* element sitting
    # directly in the paragraph -- the hyperlink wrapper when there is one,
    # otherwise the bare run itself. `container` is that same thing when a
    # hyperlink was created, but when there wasn't one it's still
    # `paragraph._p` (the parent run_el was added to, not run_el itself).
    wrappable = container if href else run_el

    if delete is not None:
        _wrap_tracked_change(paragraph, wrappable, "w:del", delete, ctx)
    elif insert is not None:
        _wrap_tracked_change(paragraph, wrappable, "w:ins", insert, ctx)


def _apply_run_marks(r_pr, marks: list[dict[str, Any]]) -> None:
    if _mark(marks, "bold") is not None:
        etree.SubElement(r_pr, qn("w:b"))
    if _mark(marks, "italic") is not None:
        etree.SubElement(r_pr, qn("w:i"))
    if _mark(marks, "underline") is not None:
        u = etree.SubElement(r_pr, qn("w:u"))
        u.set(qn("w:val"), "single")
    if _mark(marks, "code") is not None:
        rfonts = etree.SubElement(r_pr, qn("w:rFonts"))
        for attr in ("w:ascii", "w:hAnsi", "w:cs"):
            rfonts.set(qn(attr), "Consolas")
    if _mark(marks, "link") is not None:
        style = etree.SubElement(r_pr, qn("w:rStyle"))
        style.set(qn("w:val"), "Hyperlink")


def _marks_minus_plus(marks: list[dict[str, Any]], removed: list[Any], added: list[Any]) -> list[dict[str, Any]]:
    """The marks a run had *before* a suggested formatting change: today's
    marks, with what the suggestion added taken back out and what it removed
    put back -- the exact inverse of `suggestion_check.py`'s own reversal,
    which does the same thing in the other direction to check a save."""
    added_keys = {(m.get("type"), str(m.get("attrs") or {})) for m in added if isinstance(m, dict)}
    kept = [m for m in marks if (m.get("type"), str(m.get("attrs") or {})) not in added_keys]
    for m in removed:
        if isinstance(m, dict):
            kept.append({"type": m.get("type"), "attrs": m.get("attrs") or {}})
    return kept


def _apply_format_change(r_pr, fmt_mark: dict[str, Any], all_marks: list[dict[str, Any]], ctx: _Ctx) -> None:
    """Records what this run's formatting is suggested *away from*.

    The run's current marks (already written into `r_pr` by
    `_apply_run_marks`, from `all_marks`) are today's formatting; this adds a
    `w:rPrChange` holding what it looked like before -- today's marks with the
    suggestion's own `added` taken back out and its `removed` put back, the
    exact inverse of what `suggestion_check.py` computes to check a save.
    """
    attrs = fmt_mark.get("attrs") or {}
    added, removed = attrs.get("added") or [], attrs.get("removed") or []
    old_marks = _marks_minus_plus(all_marks, removed, added)

    change = etree.SubElement(r_pr, qn("w:rPrChange"))
    change.set(qn("w:id"), str(ctx.change_id()))
    change.set(qn("w:author"), str(attrs.get("authorName") or "Someone"))
    change.set(qn("w:date"), _change_date(attrs.get("at")))
    old_pr = etree.SubElement(change, qn("w:rPr"))
    _apply_run_marks(old_pr, old_marks)


def _wrap_tracked_change(paragraph: DocxParagraph, run_el, tag: str, mark: dict[str, Any], ctx: _Ctx) -> None:
    attrs = mark.get("attrs") or {}
    wrapper = etree.Element(qn(tag))
    wrapper.set(qn("w:id"), str(ctx.change_id()))
    wrapper.set(qn("w:author"), str(attrs.get("authorName") or "Someone"))
    wrapper.set(qn("w:date"), _change_date(attrs.get("at")))
    run_el.addprevious(wrapper)
    paragraph._p.remove(run_el)
    wrapper.append(run_el)


def _change_date(raw: Any) -> str:
    if isinstance(raw, str) and raw:
        return raw if raw.endswith("Z") or "+" in raw[10:] else raw + "Z"
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


# -------------------------------------------------------------- footnotes


def _add_footnote_reference(paragraph: DocxParagraph, text: str, ctx: _Ctx) -> None:
    if not any(s.name == "Footnote Text" for s in ctx.doc.styles):
        ctx.doc.styles.add_style("Footnote Text", WD_STYLE_TYPE.PARAGRAPH)
        ctx.doc.styles.add_style("Footnote Reference", WD_STYLE_TYPE.CHARACTER)

    note_id = ctx.footnote_id()
    run_el = etree.SubElement(paragraph._p, qn("w:r"))
    r_pr = etree.SubElement(run_el, qn("w:rPr"))
    r_style = etree.SubElement(r_pr, qn("w:rStyle"))
    r_style.set(qn("w:val"), "FootnoteReference")
    ref = etree.SubElement(run_el, qn("w:footnoteReference"))
    ref.set(qn("w:id"), str(note_id))
    ctx.footnotes.append((note_id, text))


def _flush_footnotes(ctx: _Ctx) -> None:
    if not ctx.footnotes:
        return
    parts = [
        '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>',
        (
            '<w:footnote w:type="continuationSeparator" w:id="0">'
            "<w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>"
        ),
    ]
    for note_id, text in ctx.footnotes:
        safe_text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        parts.append(
            f'<w:footnote w:id="{note_id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr>'
            '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>'
            f'<w:r><w:t xml:space="preserve"> {safe_text}</w:t></w:r></w:p></w:footnote>'
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        + "".join(parts)
        + "</w:footnotes>"
    ).encode("utf-8")
    part = Part(PackURI("/word/footnotes.xml"), CT.WML_FOOTNOTES, xml, ctx.doc.part.package)
    ctx.doc.part.relate_to(part, RT.FOOTNOTES)


# ---------------------------------------------------------- header/footer


def _write_header_footer(doc: DocxDocument, hf: HeaderFooter, ctx: _Ctx) -> None:
    section = doc.sections[0]

    if hf.different_first:
        section.different_first_page_header_footer = True
        _fill_slots(section.first_page_header, hf.first_header, ctx)
        _fill_slots(section.first_page_footer, hf.first_footer, ctx)

    section.header.is_linked_to_previous = False
    section.footer.is_linked_to_previous = False
    _fill_slots(section.header, hf.header, ctx)
    _fill_slots(section.footer, hf.footer, ctx)
    # `different_odd_even` (the even-page header/footer part) is a named
    # scope cut -- see the module docstring.


def _fill_slots(part, slots: Slots, ctx: _Ctx) -> None:
    paragraph = part.paragraphs[0]
    paragraph.text = ""
    zones = [slots.left, slots.center, slots.right]
    for i, zone in enumerate(zones):
        if i > 0:
            paragraph.add_run("\t")
        for inline in zone:
            _write_header_inline(paragraph, inline, ctx)


def _write_header_inline(paragraph: DocxParagraph, inline: Inline, ctx: _Ctx) -> None:
    if inline.type == "text":
        run = paragraph.add_run(inline.text)
        for mark in inline.marks or []:
            if mark.type == "bold":
                run.bold = True
            elif mark.type == "italic":
                run.italic = True
        return

    # A page field: PAGE or NUMPAGES, built the same low-level way
    # `docx_import.py`'s counterpart reads them -- python-docx has no helper
    # for inserting a live field either.
    instr = "PAGE" if inline.type == "pageNumber" else "NUMPAGES"
    _add_simple_field(paragraph, instr)


def _add_simple_field(paragraph: DocxParagraph, instr: str) -> None:
    fld = etree.SubElement(paragraph._p, qn("w:fldSimple"))
    fld.set(qn("w:instr"), instr)
    run = etree.SubElement(fld, qn("w:r"))
    t = etree.SubElement(run, qn("w:t"))
    t.text = "1"  # The cached value Word shows before it recalculates fields -- any placeholder is fine.
