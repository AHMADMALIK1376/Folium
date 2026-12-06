"""A feature inventory for .docx files, and a coverage report across a set of
them (#66).

This exists to answer one question about the 30-document test set in
``backend/tests/fixtures/docx/``: does it, as a whole, actually exercise every
feature the .docx import (#67) and export (#68) will need to get right? There
is no import pipeline to round-trip through yet, so "fidelity" here means
something narrower than it will later: for each document, what does it
contain, and across the set, is every tracked feature present in at least one
document. Once #67 lands, this same ``inventory()`` is the natural tool to
compare a source .docx against what Folium re-exports from it.

Kept deliberately shallow: counts and presence, not a structural diff. A
feature is "present" if python-docx (or the underlying OOXML, for the two
things python-docx does not expose) finds at least one of it; nothing here
judges whether the formatting is exactly right.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Union

from docx import Document
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from docx.table import Table

PathLike = Union[str, Path]

# Every key this module reports, in the order a report should list them. A
# document with none of these is a valid (if boring) fixture; the coverage
# report is what says whether the *set* still has a gap.
FEATURES: tuple[str, ...] = (
    "heading_1",
    "heading_2",
    "heading_3",
    "bullet_list_items",
    "numbered_list_items",
    "tables",
    "table_cells",
    "images",
    "footnotes",
    "headers",
    "footers",
    "page_breaks",
    "section_breaks",
    "hyperlinks",
    "bold_runs",
    "italic_runs",
    "underline_runs",
)


def _heading_level(style_name: str) -> int | None:
    if not style_name.startswith("Heading "):
        return None
    try:
        return int(style_name.removeprefix("Heading "))
    except ValueError:
        return None


def _iter_paragraphs(doc: Document):
    """Every paragraph in the body, including ones inside table cells --
    tables are routinely used for layout (letters, forms), and a feature used
    only inside a table should still count as present."""
    yield from doc.paragraphs
    for table in doc.tables:
        yield from _iter_table_paragraphs(table)


def _iter_table_paragraphs(table: Table):
    for row in table.rows:
        for cell in row.cells:
            yield from cell.paragraphs
            for nested in cell.tables:
                yield from _iter_table_paragraphs(nested)


def _count_page_breaks(paragraphs) -> int:
    count = 0
    for paragraph in paragraphs:
        for run in paragraph.runs:
            for br in run._element.findall(qn("w:br")):
                if br.get(qn("w:type")) == "page":
                    count += 1
    return count


def _count_hyperlinks(paragraphs) -> int:
    return sum(len(paragraph.hyperlinks) for paragraph in paragraphs)


def _count_run_formatting(paragraphs) -> tuple[int, int, int]:
    bold = italic = underline = 0
    for paragraph in paragraphs:
        for run in paragraph.runs:
            if run.bold:
                bold += 1
            if run.italic:
                italic += 1
            if run.underline:
                underline += 1
    return bold, italic, underline


def _count_footnotes(doc: Document) -> int:
    """python-docx has no footnotes API (see generate.py's docstring for why
    and how they are written), so this reads the part directly: one
    <w:footnote> per real footnote, which excludes the two reserved entries
    every footnotes.xml carries for the separator and continuation
    separator."""
    for rel in doc.part.rels.values():
        if rel.reltype != RT.FOOTNOTES:
            continue
        root = rel.target_part.element if hasattr(rel.target_part, "element") else None
        if root is None:
            from lxml import etree

            root = etree.fromstring(rel.target_part.blob)
        real = [
            el
            for el in root.findall(qn("w:footnote"))
            if el.get(qn("w:type")) not in ("separator", "continuationSeparator")
        ]
        return len(real)
    return 0


def _has_text(paragraphs) -> bool:
    return any(p.text.strip() for p in paragraphs)


def inventory(path: PathLike) -> dict[str, int | bool]:
    """The feature counts for one .docx file. Raises if the file cannot be
    opened as a .docx at all -- a corrupt or missing fixture should fail the
    test that reads it, not report an empty inventory."""
    doc = Document(str(path))
    paragraphs = list(_iter_paragraphs(doc))

    headings = {1: 0, 2: 0, 3: 0}
    bullets = numbers = 0
    for paragraph in paragraphs:
        level = _heading_level(paragraph.style.name)
        if level is not None:
            headings[min(level, 3)] = headings.get(min(level, 3), 0) + 1
            continue
        style_name = paragraph.style.name
        if style_name.startswith("List Bullet"):
            bullets += 1
        elif style_name.startswith("List Number"):
            numbers += 1

    tables = doc.tables
    table_cells = sum(len(row.cells) for table in tables for row in table.rows)

    headers = any(
        not section.header.is_linked_to_previous and _has_text(section.header.paragraphs)
        for section in doc.sections
    )
    footers = any(
        not section.footer.is_linked_to_previous and _has_text(section.footer.paragraphs)
        for section in doc.sections
    )

    bold_runs, italic_runs, underline_runs = _count_run_formatting(paragraphs)

    return {
        "heading_1": headings[1],
        "heading_2": headings[2],
        "heading_3": headings[3],
        "bullet_list_items": bullets,
        "numbered_list_items": numbers,
        "tables": len(tables),
        "table_cells": table_cells,
        "images": len(doc.inline_shapes),
        "footnotes": _count_footnotes(doc),
        "headers": headers,
        "footers": footers,
        "page_breaks": _count_page_breaks(paragraphs),
        "section_breaks": max(len(doc.sections) - 1, 0),
        "hyperlinks": _count_hyperlinks(paragraphs),
        "bold_runs": bold_runs,
        "italic_runs": italic_runs,
        "underline_runs": underline_runs,
    }


@dataclass(frozen=True)
class FeatureCoverage:
    present: bool
    # One document name that exercises the feature, so a "missing" report can
    # also double as "here's where to look" for a feature that is present.
    example: str | None
    documents: tuple[str, ...]


def coverage(inventories: dict[str, dict[str, int | bool]]) -> dict[str, FeatureCoverage]:
    """Across every document's inventory, which tracked features appear at
    least once, and where. The per-document pass/fail the issue asks for is
    this: a feature "fails" the set if no document in it exercises the
    feature at all."""
    report: dict[str, FeatureCoverage] = {}
    for feature in FEATURES:
        documents = tuple(
            name for name, inv in inventories.items() if inv.get(feature) not in (0, False, None)
        )
        report[feature] = FeatureCoverage(
            present=len(documents) > 0,
            example=documents[0] if documents else None,
            documents=documents,
        )
    return report
