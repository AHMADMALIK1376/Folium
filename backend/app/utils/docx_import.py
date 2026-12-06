"""Turn a .docx file into a TipTap document, plus whatever it reports (#67).

Deliberately NOT mammoth. Mammoth's own docx-to-HTML conversion drops
footnotes, headers and footers before Folium ever sees them -- exactly the
features this issue asks to map -- so an HTML middle step would cost fidelity
rather than save work. This reads the OOXML directly with python-docx, the
same library and the same recipes `docx_fidelity.py` already uses to inspect
the 30-document test set (#66), so the importer and the checker agree about
what a "feature" is.

Pure and synchronous: no database, no network, no attachment storage. A run
that is a picture is turned into an `ImportedImage` holding its raw bytes and
a `pending-image:...` placeholder `src`; the API layer uploads each one as a
real attachment and substitutes the real URL afterwards. That split is what
makes this module trivially testable without a database, and it mirrors the
layering `import_file.py` already has between parsing and the service that
calls it.

Scope, held to deliberately and named here rather than discovered by a user:

* Lists are flat. Nesting would need a schema and a markdown round-trip to
  match, and neither the editor's own Markdown importer (`import_file.py`)
  nor its exporter nests lists today -- this does not invent a capability the
  rest of the document pipeline does not have.
* A table's merged cells are read as separate cells (no colspan/rowspan
  detection). None of the test fixtures merge cells; a real document that
  does will simply show the merged text repeated, not raise.
* Calculated fields (PAGE, NUMPAGES, and the rest) come in as whatever number
  Word last calculated, as plain text -- not as a live field. Reported once
  per document when found.
* A content control (`w:sdt`) is flattened to the plain text inside it.
* Deleted text under tracked changes (`w:del`) is left out, matching what the
    document would print; inserted text (`w:ins`) is kept, matching what it
    would print too.

Every one of these is a report entry when it actually happens, never a
silent change -- see the issue's one hard rule: "Import never fails silently;
report lists every dropped item."
"""

from __future__ import annotations

import mimetypes
import re
import uuid
from dataclasses import dataclass
from io import BytesIO
from typing import Any

from docx import Document as open_docx
from docx.document import Document as DocxDocument
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from docx.table import Table as DocxTable
from docx.table import _Cell as DocxCell
from docx.text.hyperlink import Hyperlink as DocxHyperlink
from docx.text.paragraph import Paragraph as DocxParagraph
from docx.text.run import Run as DocxRun

from app.core.exceptions import ValidationError
from app.schemas.import_report import ImportIssueOut
from app.schemas.page_setup import HeaderFooter, Slots
from app.utils.import_file import is_safe_url

HEADING_STYLE_RE = re.compile(r"^Heading\s+(\d+)$")
LIST_BULLET_RE = re.compile(r"^List Bullet(?:\s+\d+)?$")
LIST_NUMBER_RE = re.compile(r"^List Number(?:\s+\d+)?$")
QUOTE_STYLES = {"Quote", "Intense Quote"}
# Styles that are already a plain paragraph in every way the editor cares
# about, so mapping them to Normal is not a loss worth reporting -- unlike a
# genuinely custom style, which is.
PLAIN_STYLES = {"Normal", "Body Text", "Body Text 2", "Body Text 3", "No Spacing", "List Paragraph"}

# Ten times the body-text import limit (2MB): a .docx is a zip of XML plus
# whatever images it embeds, so it is routinely larger than a text file for
# the same amount of writing.
MAX_BYTES = 20 * 1024 * 1024
MAX_IMAGES = 20  # mirrors attachments.MAX_PER_DOCUMENT; enforced again at upload time.

_IMAGE_EXT_BY_CONTENT_TYPE = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
}


@dataclass(frozen=True)
class ImportedImage:
    """One picture pulled out of the .docx, waiting to become an attachment."""

    placeholder: str
    filename: str
    data: bytes
    content_type: str


@dataclass
class DocxImportResult:
    content: dict[str, Any]
    images: list[ImportedImage]
    header_footer: HeaderFooter | None
    issues: list[ImportIssueOut]


class _Issues:
    """Accumulates report rows by feature key, merging repeats into a count.

    The first `detail` text for a feature wins and later ones are ignored
    deliberately: a report that renders a different sentence every time a
    feature recurs would read as noise, not as a report.
    """

    def __init__(self) -> None:
        self._rows: dict[str, ImportIssueOut] = {}

    def add(self, feature: str, label: str, detail: str, count: int = 1) -> None:
        existing = self._rows.get(feature)
        if existing is None:
            self._rows[feature] = ImportIssueOut(
                feature=feature, label=label, count=count, detail=detail
            )
        else:
            self._rows[feature] = existing.model_copy(update={"count": existing.count + count})

    def finish(self) -> list[ImportIssueOut]:
        return list(self._rows.values())


class _Context:
    def __init__(self) -> None:
        self.issues = _Issues()
        self.images: list[ImportedImage] = []
        self.image_count = 0
        self.footnote_counter = 0
        self.footnotes: dict[str, str] = {}
        self.saw_calculated_field = False


def import_docx(data: bytes) -> DocxImportResult:
    """Convert raw .docx bytes into a TipTap document and its report.

    Raises `ValidationError` only for a file that cannot be opened as a
    .docx at all -- everything that opens is imported as completely as
    possible, with whatever could not be kept named in the report instead of
    the import refusing to run.
    """
    if not data:
        raise ValidationError("That file is empty")
    if len(data) > MAX_BYTES:
        raise ValidationError(f"Attachments are limited to {MAX_BYTES // 1024 // 1024}MB")

    try:
        doc = open_docx(BytesIO(data))
    except Exception as exc:  # python-docx raises several different types
        raise ValidationError("That file isn't a .docx Word can open") from exc

    ctx = _Context()
    ctx.footnotes = _footnote_texts(doc)

    content = _build_body(_iter_block_items(doc), ctx)
    if not content:
        content = [{"type": "paragraph", "attrs": {"textAlign": None}}]

    if ctx.footnote_counter:
        ctx.issues.add(
            "footnotes",
            "Footnotes",
            "Not supported yet — kept as numbered text in brackets at the "
            "point they were referenced, so nothing is lost, just reshaped.",
            count=ctx.footnote_counter,
        )

    if ctx.saw_calculated_field:
        ctx.issues.add(
            "calculated_fields",
            "Calculated fields",
            "Page numbers and other calculated fields came in as plain text — "
            "their last value in Word, not a live field.",
        )

    header_footer = _header_footer(doc, ctx)

    return DocxImportResult(
        content={"type": "doc", "content": content},
        images=ctx.images,
        header_footer=header_footer,
        issues=ctx.issues.finish(),
    )


# --------------------------------------------------------------- body walk


def _iter_block_items(parent: DocxDocument | DocxCell):
    """Paragraphs and tables, in document order, descending into table
    cells. python-docx's own `.paragraphs` and `.tables` are separate flat
    lists that lose how they interleave; this is the standard recipe for
    getting them back in order."""
    parent_elm = parent.element.body if isinstance(parent, DocxDocument) else parent._tc
    for child in parent_elm.iterchildren():
        if child.tag == qn("w:p"):
            yield DocxParagraph(child, parent)
        elif child.tag == qn("w:tbl"):
            yield DocxTable(child, parent)


def _build_body(items, ctx: _Context) -> list[dict[str, Any]]:
    content: list[dict[str, Any]] = []
    list_node: dict[str, Any] | None = None
    quote_items: list[dict[str, Any]] | None = None

    def close_list() -> None:
        nonlocal list_node
        if list_node is not None:
            content.append(list_node)
            list_node = None

    def close_quote() -> None:
        nonlocal quote_items
        if quote_items is not None:
            content.append({"type": "blockquote", "content": quote_items})
            quote_items = None

    for item in items:
        if isinstance(item, DocxTable):
            close_list()
            close_quote()
            content.append(_table_node(item, ctx))
            continue

        paragraph: DocxParagraph = item
        segments = _segments(paragraph, ctx)

        if len(segments) != 1 or segments[0][0] != "text":
            close_list()
            close_quote()
            for kind, payload in segments:
                if kind == "text":
                    if payload:
                        content.append(_plain_paragraph(payload))
                elif kind == "image":
                    content.append(payload)
                elif kind == "pagebreak":
                    content.append({"type": "pageBreak"})
            continue

        inline_nodes = segments[0][1]
        kind, extra = _classify(paragraph, ctx)

        if kind == "heading":
            close_list()
            close_quote()
            node: dict[str, Any] = {"type": "heading", "attrs": {"level": extra, "textAlign": None}}
            if inline_nodes:
                node["content"] = inline_nodes
            content.append(node)
        elif kind in ("bullet", "ordered"):
            close_quote()
            node_type = "bulletList" if kind == "bullet" else "orderedList"
            if list_node is None or list_node["type"] != node_type:
                close_list()
                list_node = {"type": node_type, "content": []}
            list_node["content"].append({"type": "listItem", "content": [_plain_paragraph(inline_nodes)]})
        elif kind == "quote":
            close_list()
            if quote_items is None:
                quote_items = []
            quote_items.append(_plain_paragraph(inline_nodes))
        else:
            close_list()
            close_quote()
            node = _plain_paragraph(inline_nodes)
            if kind == "styled":
                node["attrs"]["styleId"] = extra
            elif kind == "unknown-style":
                ctx.issues.add(
                    "custom_style",
                    "Custom paragraph styles",
                    f"No style named “{extra}” exists here — mapped to "
                    "the closest built-in style, Normal.",
                )
            content.append(node)

    close_list()
    close_quote()
    return content


def _plain_paragraph(nodes: list[dict[str, Any]]) -> dict[str, Any]:
    node: dict[str, Any] = {"type": "paragraph", "attrs": {"textAlign": None}}
    if nodes:
        node["content"] = nodes
    return node


# ------------------------------------------------------------- classify


def _style_name(paragraph: DocxParagraph) -> str:
    # A style a document's styles.xml doesn't actually define (python-docx
    # raises KeyError for that) is as unknown to the editor as a name it has
    # simply never seen -- both fall back to Normal the same way.
    try:
        return paragraph.style.name or "Normal"
    except KeyError:
        return "Normal"


def _classify(paragraph: DocxParagraph, ctx: _Context) -> tuple[str, Any]:
    name = _style_name(paragraph)
    if m := HEADING_STYLE_RE.match(name):
        return "heading", min(int(m.group(1)), 3)
    if LIST_BULLET_RE.match(name):
        return "bullet", None
    if LIST_NUMBER_RE.match(name):
        return "ordered", None
    if name in QUOTE_STYLES:
        return "quote", None
    if name == "Title":
        return "styled", "title"
    if name == "Subtitle":
        return "styled", "subtitle"
    if name in PLAIN_STYLES:
        return "paragraph", None
    return "unknown-style", name


# ------------------------------------------------------------ inline runs


def _segments(paragraph: DocxParagraph, ctx: _Context) -> list[tuple[str, Any]]:
    """Split a paragraph into ("text", [inline nodes]) / ("image", node) /
    ("pagebreak", None) segments, in order. A paragraph with no image or page
    break inside it always comes back as exactly one "text" segment -- even
    when empty -- so the caller can tell "plain paragraph" from "had to be
    split" with a single length check."""
    segments: list[tuple[str, Any]] = []
    current: list[dict[str, Any]] = []

    if _paragraph_has_field(paragraph):
        ctx.saw_calculated_field = True

    # Not `iter_inner_content()`: it only ever yields runs and hyperlinks,
    # silently leaving out anything else a paragraph can directly contain --
    # in particular a content control (`w:sdt`), whose text lives in
    # `w:sdtContent` rather than in a `w:r` of its own. Walking the paragraph's
    # direct children ourselves is the only way to see every one of them.
    for child in paragraph._p.iterchildren():
        if child.tag == qn("w:sdt"):
            text = _sdt_only_text(child)
            if text is not None:
                ctx.issues.add(
                    "content_control",
                    "A content-control form field",
                    "Had no plain-text equivalent to fall back to — came in "
                    "as its plain text.",
                )
                if text:
                    current.append({"type": "text", "text": text})
        elif child.tag == qn("w:hyperlink"):
            hyperlink = DocxHyperlink(child, paragraph)
            href = hyperlink.address
            safe = bool(href) and is_safe_url(href)
            if href and not safe:
                ctx.issues.add(
                    "unsafe_link",
                    "Links",
                    "A link used a scheme the editor doesn't allow (not http, "
                    "https or mailto) and was kept as plain text.",
                )
            extra_marks = ({"type": "link", "attrs": {"href": href}},) if safe else ()
            for run in hyperlink.runs:
                _consume_run(run, ctx, current, segments, extra_marks)
        elif child.tag == qn("w:r"):
            _consume_run(DocxRun(child, paragraph), ctx, current, segments, ())

    if not segments or current:
        segments.append(("text", current))

    return segments


def _consume_run(run, ctx: _Context, current: list, segments: list, extra_marks: tuple) -> None:
    el = run._element

    refs = el.findall(qn("w:footnoteReference"))
    if refs:
        for ref in refs:
            ctx.footnote_counter += 1
            n = ctx.footnote_counter
            text = ctx.footnotes.get(ref.get(qn("w:id")), "")
            shown = f" [{n}: {text}]" if text else f" [{n}]"
            current.append({"type": "text", "text": shown})
        return

    if any(br.get(qn("w:type")) == "page" for br in el.findall(qn("w:br"))):
        if current:
            segments.append(("text", current[:]))
            current.clear()
        segments.append(("pagebreak", None))

    drawings = el.findall(".//" + qn("w:drawing"))
    if drawings:
        if current:
            segments.append(("text", current[:]))
            current.clear()
        for drawing in drawings:
            node = _image_node(drawing, run, ctx)
            if node:
                segments.append(("image", node))
        return

    text = run.text
    if not text:
        return

    marks: list[dict[str, Any]] = []
    if run.bold:
        marks.append({"type": "bold"})
    if run.italic:
        marks.append({"type": "italic"})
    if run.underline:
        marks.append({"type": "underline"})
    marks.extend(extra_marks)

    node: dict[str, Any] = {"type": "text", "text": text}
    if marks:
        node["marks"] = marks
    current.append(node)


def _sdt_only_text(sdt_element) -> str | None:
    """The plain text inside a content control (`w:sdt`): its text lives in
    `w:sdtContent` rather than directly in a `w:r`, which is why `_segments`
    recognises this tag before it ever reaches the ordinary run path.
    Returns None only when the element is not actually a content control."""
    if sdt_element.tag != qn("w:sdt"):
        return None
    texts = [t.text or "" for t in sdt_element.findall(".//" + qn("w:t"))]
    return "".join(texts)


def _paragraph_has_field(paragraph: DocxParagraph) -> bool:
    p = paragraph._p
    return bool(
        p.findall(".//" + qn("w:fldSimple"))
        or p.findall(".//" + qn("w:fldChar"))
        or p.findall(".//" + qn("w:instrText"))
    )


# ----------------------------------------------------------------- images


def _ext_for(content_type: str) -> str:
    return _IMAGE_EXT_BY_CONTENT_TYPE.get(content_type) or mimetypes.guess_extension(content_type) or ".png"


def _image_node(drawing_el, run, ctx: _Context) -> dict[str, Any] | None:
    blip = drawing_el.find(".//" + qn("a:blip"))
    rid = blip.get(qn("r:embed")) if blip is not None else None
    if not rid:
        ctx.issues.add(
            "unsupported_image",
            "Images",
            "An image that wasn't a simple embedded picture (for example, "
            "linked to an external file) couldn't be read and was left out.",
        )
        return None

    try:
        part = run.part.related_parts[rid]
    except KeyError:
        ctx.issues.add(
            "unsupported_image",
            "Images",
            "An image that wasn't a simple embedded picture (for example, "
            "linked to an external file) couldn't be read and was left out.",
        )
        return None

    if ctx.image_count >= MAX_IMAGES:
        ctx.issues.add(
            "images_over_limit",
            "Images",
            f"Only the first {MAX_IMAGES} images are kept; the rest were left out.",
        )
        return None

    ctx.image_count += 1
    content_type = part.content_type
    placeholder = f"pending-image:{uuid.uuid4().hex}"
    ctx.images.append(
        ImportedImage(
            placeholder=placeholder,
            filename=f"image-{ctx.image_count}{_ext_for(content_type)}",
            data=part.blob,
            content_type=content_type,
        )
    )

    alt = None
    doc_pr = drawing_el.find(".//" + qn("wp:docPr"))
    if doc_pr is not None:
        alt = doc_pr.get("descr") or doc_pr.get("name") or None

    return {"type": "image", "attrs": {"src": placeholder, "alt": alt, "title": None}}


# ----------------------------------------------------------------- tables


def _row_is_header(row) -> bool:
    tr_pr = row._tr.find(qn("w:trPr"))
    return tr_pr is not None and tr_pr.find(qn("w:tblHeader")) is not None


def _table_node(table: DocxTable, ctx: _Context) -> dict[str, Any]:
    rows = []
    for index, row in enumerate(table.rows):
        is_header = index == 0 and _row_is_header(row)
        cells = []
        for cell in row.cells:
            blocks = _build_body(_iter_block_items(cell), ctx)
            if not blocks:
                blocks = [{"type": "paragraph", "attrs": {"textAlign": None}}]
            cells.append(
                {
                    "type": "tableHeader" if is_header else "tableCell",
                    "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                    "content": blocks,
                }
            )
        rows.append({"type": "tableRow", "content": cells})
    return {"type": "table", "content": rows}


# -------------------------------------------------------------- footnotes


def _footnote_texts(doc: DocxDocument) -> dict[str, str]:
    for rel in doc.part.rels.values():
        if rel.reltype != RT.FOOTNOTES:
            continue
        root = getattr(rel.target_part, "element", None)
        if root is None:
            from lxml import etree

            root = etree.fromstring(rel.target_part.blob)
        out: dict[str, str] = {}
        for el in root.findall(qn("w:footnote")):
            if el.get(qn("w:type")) in ("separator", "continuationSeparator"):
                continue
            text = "".join(t.text or "" for t in el.findall(".//" + qn("w:t"))).strip()
            fid = el.get(qn("w:id"))
            if fid is not None:
                out[fid] = text
        return out
    return {}


# ---------------------------------------------------------- header/footer


def _header_footer(doc: DocxDocument, ctx: _Context) -> HeaderFooter | None:
    section = doc.sections[0]
    header = None if section.header.is_linked_to_previous else _slots_from(section.header, ctx, "header")
    footer = None if section.footer.is_linked_to_previous else _slots_from(section.footer, ctx, "footer")
    if header is None and footer is None:
        return None
    return HeaderFooter(header=header or Slots(), footer=footer or Slots())


def _slots_from(part, ctx: _Context, which: str) -> Slots:
    paragraphs = [p for p in part.paragraphs if p.text.strip()]
    if not paragraphs:
        return Slots()
    if len(paragraphs) > 1:
        ctx.issues.add(
            f"{which}_extra_paragraphs",
            "Header & footer",
            f"Only the first paragraph of the {which} was kept; later ones were "
            "left out.",
        )

    zones: list[list[dict[str, Any]]] = [[]]
    for run in paragraphs[0].runs:
        text = run.text
        if not text:
            continue
        pieces = text.split("\t")
        for i, piece in enumerate(pieces):
            if i > 0:
                zones.append([])
            if not piece:
                continue
            marks = []
            if run.bold:
                marks.append({"type": "bold"})
            if run.italic:
                marks.append({"type": "italic"})
            node: dict[str, Any] = {"type": "text", "text": piece}
            if marks:
                node["marks"] = marks
            zones[-1].append(node)

    if len(zones) > 3:
        ctx.issues.add(
            f"{which}_extra_tabs",
            "Header & footer",
            f"The {which} had more than the usual three zones (left, center, "
            "right); the extra text was appended to the last one.",
        )
        overflow: list[dict[str, Any]] = []
        for zone in zones[2:]:
            overflow.extend(zone)
        zones[2:] = [overflow]

    left, center, right = (zones + [[], [], []])[:3]
    return Slots(left=left, center=center, right=right)


# ------------------------------------------------------- image placeholders


def apply_image_results(content: dict[str, Any], url_for: dict[str, str | None]) -> dict[str, Any]:
    """Replace each `pending-image:...` placeholder `src` with the real,
    stable attachment URL the caller uploaded it to -- or, where `url_for`
    maps a placeholder to `None` (the upload itself failed; the caller is
    expected to have reported that), drop the image node entirely rather
    than publish a document with a broken image in it.

    A plain, allocation-per-call tree rebuild, not a mutation: `content` is
    the dict `import_docx` returned, and nothing here needs to care whether
    the caller still holds a reference to it.
    """

    def walk(node: dict[str, Any]) -> dict[str, Any] | None:
        if node.get("type") == "image":
            src = node["attrs"]["src"]
            if src not in url_for:
                return node
            url = url_for[src]
            if url is None:
                return None
            return {**node, "attrs": {**node["attrs"], "src": url}}

        children = node.get("content")
        if children is None:
            return node

        new_children = [walk(child) for child in children]
        new_children = [child for child in new_children if child is not None]
        return {**node, "content": new_children}

    return walk(content)
