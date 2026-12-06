"""Tests for the .docx fidelity checker (#66).

These build small, self-contained documents with python-docx rather than
reading the 30-file fixture set, so a rule's test does not depend on which
fixture happens to exercise it. test_docx_fixture_set.py is what asserts the
fixture set itself is complete and versioned.
"""

from __future__ import annotations

from pathlib import Path

import docx
import pytest
from docx.enum.style import WD_STYLE_TYPE
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.opc.exceptions import PackageNotFoundError
from docx.oxml.ns import qn
from lxml import etree

from app.utils.docx_fidelity import FEATURES, coverage, inventory


def _save(doc: docx.Document, tmp_path: Path, name: str = "doc.docx") -> Path:
    path = tmp_path / name
    doc.save(path)
    return path


def _add_page_break_run(paragraph) -> None:
    run = paragraph.add_run()
    br = etree.SubElement(run._element, qn("w:br"))
    br.set(qn("w:type"), "page")


def _add_hyperlink(paragraph, url: str, text: str) -> None:
    r_id = paragraph.part.relate_to(url, RT.HYPERLINK, is_external=True)
    hyperlink = etree.SubElement(paragraph._p, qn("w:hyperlink"))
    hyperlink.set(qn("r:id"), r_id)
    run = etree.SubElement(hyperlink, qn("w:r"))
    t = etree.SubElement(run, qn("w:t"))
    t.text = text


def _add_footnote(doc: docx.Document, paragraph, note_id: int, text: str) -> None:
    """Mirrors the recipe generate.py uses for the real fixtures: a
    footnoteReference run in the body, a matching <w:footnote> written to a
    footnotes.xml part related to the document part. python-docx has no
    built-in support for footnotes, so this goes through its underlying oxml
    and package APIs directly -- see the module docstring in generate.py for
    the longer version of this note.
    """
    if not any(s.name == "Footnote Text" for s in doc.styles):
        doc.styles.add_style("Footnote Text", WD_STYLE_TYPE.PARAGRAPH)
        doc.styles.add_style("Footnote Reference", WD_STYLE_TYPE.CHARACTER)

    run = paragraph.add_run()
    rpr = run._element.get_or_add_rPr()
    rstyle = etree.SubElement(rpr, qn("w:rStyle"))
    rstyle.set(qn("w:val"), "FootnoteReference")
    ref = etree.SubElement(run._element, qn("w:footnoteReference"))
    ref.set(qn("w:id"), str(note_id))

    existing = getattr(doc, "_test_footnotes", None)
    if existing is None:
        existing = []
        doc._test_footnotes = existing
    existing.append((note_id, text))


def _flush_footnotes(doc: docx.Document) -> None:
    from docx.opc.constants import CONTENT_TYPE as CT
    from docx.opc.packuri import PackURI
    from docx.opc.part import Part

    notes = getattr(doc, "_test_footnotes", None)
    if not notes:
        return

    body = [
        '<w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>',
        (
            '<w:footnote w:type="continuationSeparator" w:id="0">'
            "<w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>"
        ),
    ]
    for note_id, text in notes:
        body.append(
            f'<w:footnote w:id="{note_id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr>'
            '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>'
            f'<w:r><w:t xml:space="preserve"> {text}</w:t></w:r></w:p></w:footnote>'
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        + "".join(body)
        + "</w:footnotes>"
    ).encode("utf-8")

    part = Part(PackURI("/word/footnotes.xml"), CT.WML_FOOTNOTES, xml, doc.part.package)
    doc.part.relate_to(part, RT.FOOTNOTES)


def test_counts_headings_by_level(tmp_path):
    doc = docx.Document()
    doc.add_heading("Chapter one", level=1)
    doc.add_heading("Background", level=2)
    doc.add_heading("Background", level=2)
    doc.add_heading("Detail", level=3)

    inv = inventory(_save(doc, tmp_path))

    assert inv["heading_1"] == 1
    assert inv["heading_2"] == 2
    assert inv["heading_3"] == 1


def test_counts_bullet_and_numbered_list_items(tmp_path):
    doc = docx.Document()
    doc.add_paragraph("First", style="List Bullet")
    doc.add_paragraph("Second", style="List Bullet")
    doc.add_paragraph("One", style="List Number")

    inv = inventory(_save(doc, tmp_path))

    assert inv["bullet_list_items"] == 2
    assert inv["numbered_list_items"] == 1


def test_counts_tables_and_cells(tmp_path):
    doc = docx.Document()
    doc.add_table(rows=2, cols=3)

    inv = inventory(_save(doc, tmp_path))

    assert inv["tables"] == 1
    assert inv["table_cells"] == 6


def test_counts_images(tmp_path):
    from PIL import Image

    doc = docx.Document()
    image_path = tmp_path / "pixel.png"
    Image.new("RGB", (4, 4), color=(200, 30, 30)).save(image_path)
    doc.add_picture(str(image_path))

    inv = inventory(_save(doc, tmp_path, "with_image.docx"))

    assert inv["images"] == 1


def test_counts_page_breaks(tmp_path):
    doc = docx.Document()
    p = doc.add_paragraph("before")
    _add_page_break_run(p)
    doc.add_paragraph("after")

    inv = inventory(_save(doc, tmp_path))

    assert inv["page_breaks"] == 1


def test_counts_section_breaks(tmp_path):
    doc = docx.Document()
    doc.add_paragraph("Section one")
    doc.add_section()
    doc.add_paragraph("Section two")

    inv = inventory(_save(doc, tmp_path))

    # Two sections means one break between them.
    assert inv["section_breaks"] == 1


def test_detects_header_and_footer_text(tmp_path):
    doc = docx.Document()
    section = doc.sections[0]
    section.header.paragraphs[0].text = "Confidential draft"
    section.footer.paragraphs[0].text = "Page"
    doc.add_paragraph("Body")

    inv = inventory(_save(doc, tmp_path))

    assert inv["headers"] is True
    assert inv["footers"] is True


def test_a_document_with_no_header_or_footer_text_reports_neither(tmp_path):
    doc = docx.Document()
    doc.add_paragraph("Body")

    inv = inventory(_save(doc, tmp_path))

    assert inv["headers"] is False
    assert inv["footers"] is False


def test_counts_hyperlinks(tmp_path):
    doc = docx.Document()
    p = doc.add_paragraph("See ")
    _add_hyperlink(p, "https://example.com/guide", "the guide")

    inv = inventory(_save(doc, tmp_path))

    assert inv["hyperlinks"] == 1


def test_counts_footnotes(tmp_path):
    doc = docx.Document()
    p = doc.add_paragraph("A claim that needs a source.")
    _add_footnote(doc, p, 1, "See the appendix for the full data.")
    _flush_footnotes(doc)

    inv = inventory(_save(doc, tmp_path))

    assert inv["footnotes"] == 1


def test_counts_bold_italic_and_underline_runs(tmp_path):
    doc = docx.Document()
    p = doc.add_paragraph()
    p.add_run("plain ")
    p.add_run("bold").bold = True
    p.add_run(" and ")
    p.add_run("italic").italic = True
    p.add_run(" and ")
    p.add_run("underlined").underline = True

    inv = inventory(_save(doc, tmp_path))

    assert inv["bold_runs"] == 1
    assert inv["italic_runs"] == 1
    assert inv["underline_runs"] == 1


def test_a_plain_document_shows_zero_or_false_for_every_feature(tmp_path):
    doc = docx.Document()
    doc.add_paragraph("Nothing special here.")

    inv = inventory(_save(doc, tmp_path))

    for feature in FEATURES:
        value = inv[feature]
        assert value in (0, False), f"{feature} should be absent, got {value!r}"


class TestCoverage:
    def test_a_feature_present_in_any_document_counts_as_covered(self, tmp_path):
        with_heading = docx.Document()
        with_heading.add_heading("Title", level=1)
        plain = docx.Document()
        plain.add_paragraph("Nothing special.")

        report = coverage(
            {
                "with_heading": inventory(_save(with_heading, tmp_path, "a.docx")),
                "plain": inventory(_save(plain, tmp_path, "b.docx")),
            }
        )

        assert report["heading_1"].present is True
        assert report["heading_1"].example == "with_heading"

    def test_a_feature_in_no_document_is_reported_as_missing(self, tmp_path):
        plain = docx.Document()
        plain.add_paragraph("Nothing special.")

        report = coverage({"plain": inventory(_save(plain, tmp_path))})

        assert report["footnotes"].present is False

    def test_reports_every_tracked_feature_even_with_one_document(self, tmp_path):
        plain = docx.Document()
        plain.add_paragraph("Nothing special.")

        report = coverage({"plain": inventory(_save(plain, tmp_path))})

        assert set(report.keys()) == set(FEATURES)


def test_inventory_rejects_a_path_that_is_not_a_docx_file(tmp_path):
    bad = tmp_path / "not_a_docx.docx"
    bad.write_text("this is not a zip file")

    with pytest.raises(PackageNotFoundError):
        inventory(bad)
