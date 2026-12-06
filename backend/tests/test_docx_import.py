"""Tests for .docx import (#67).

Built the same way test_docx_fidelity.py is: small, self-contained documents
made with python-docx, so each rule's test does not depend on which fixture
in the 30-document set happens to exercise it.
test_docx_fixture_set.py::test_every_fixture_opens_as_a_valid_docx and the
whole-set pass in test_docx_import_fixture_set.py are what cover the real
corpus, end to end.
"""

from __future__ import annotations

import docx
import pytest
from docx.enum.style import WD_STYLE_TYPE
from docx.opc.constants import RELATIONSHIP_TYPE as RT
from docx.oxml.ns import qn
from lxml import etree

from app.core.exceptions import ValidationError
from app.utils.docx_import import MAX_IMAGES, apply_image_results, import_docx


def _bytes(doc: docx.Document) -> bytes:
    import io

    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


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
            f'<w:footnote w:id="{note_id}"><w:p><w:r><w:t xml:space="preserve">{text}</w:t></w:r></w:p></w:footnote>'
        )
    xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<w:footnotes xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        + "".join(body)
        + "</w:footnotes>"
    ).encode("utf-8")

    part = Part(PackURI("/word/footnotes.xml"), CT.WML_FOOTNOTES, xml, doc.part.package)
    doc.part.relate_to(part, RT.FOOTNOTES)


def _add_content_control(paragraph, text: str) -> None:
    """A legacy content control (`w:sdt`), the shape Word writes for a
    plain-text form field. Its text lives inside `w:sdtContent`, not in a
    `w:r` directly in the paragraph -- the exact structure `_sdt_only_text`
    exists to see through."""
    sdt = etree.SubElement(paragraph._p, qn("w:sdt"))
    etree.SubElement(sdt, qn("w:sdtPr"))
    content = etree.SubElement(sdt, qn("w:sdtContent"))
    run = etree.SubElement(content, qn("w:r"))
    t = etree.SubElement(run, qn("w:t"))
    t.text = text


def _add_field(paragraph) -> None:
    """A PAGE field, the shape Word actually writes: begin / instrText /
    separate / (cached result run) / end, each its own run. The cached
    result is what a reader (and this importer) sees as the field's value."""
    p = paragraph._p

    def run_with(tag_builder):
        run = etree.SubElement(p, qn("w:r"))
        tag_builder(run)
        return run

    run_with(lambda r: etree.SubElement(r, qn("w:fldChar")).set(qn("w:fldCharType"), "begin"))
    run_with(lambda r: setattr(etree.SubElement(r, qn("w:instrText")), "text", " PAGE "))
    run_with(lambda r: etree.SubElement(r, qn("w:fldChar")).set(qn("w:fldCharType"), "separate"))
    run_with(lambda r: setattr(etree.SubElement(r, qn("w:t")), "text", "3"))
    run_with(lambda r: etree.SubElement(r, qn("w:fldChar")).set(qn("w:fldCharType"), "end"))


def _issue(result, feature: str):
    return next((i for i in result.issues if i.feature == feature), None)


# --------------------------------------------------------------- headings


def test_maps_heading_styles_by_level():
    doc = docx.Document()
    doc.add_heading("Top", level=1)
    doc.add_heading("Middle", level=2)
    doc.add_heading("Detail", level=3)

    result = import_docx(_bytes(doc))

    levels = [n["attrs"]["level"] for n in result.content["content"] if n["type"] == "heading"]
    assert levels == [1, 2, 3]


def test_clamps_heading_levels_deeper_than_three():
    doc = docx.Document()
    doc.add_heading("Deep", level=4)

    result = import_docx(_bytes(doc))

    assert result.content["content"][0]["attrs"]["level"] == 3


# ------------------------------------------------------------------ marks


def test_bold_italic_underline_runs_become_marks():
    doc = docx.Document()
    p = doc.add_paragraph()
    p.add_run("plain ")
    p.add_run("bold").bold = True
    p.add_run(" and ")
    italic = p.add_run("italic")
    italic.italic = True
    p.add_run(" and ")
    underlined = p.add_run("underlined")
    underlined.underline = True

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    marks_by_text = {r["text"]: {m["type"] for m in r.get("marks", [])} for r in runs}
    assert marks_by_text["bold"] == {"bold"}
    assert marks_by_text["italic"] == {"italic"}
    assert marks_by_text["underlined"] == {"underline"}
    assert "marks" not in runs[0]


# ------------------------------------------------------------------- lists


def test_consecutive_bullet_items_become_one_bullet_list():
    doc = docx.Document()
    doc.add_paragraph("First", style="List Bullet")
    doc.add_paragraph("Second", style="List Bullet")
    doc.add_paragraph("Not a bullet")

    result = import_docx(_bytes(doc))

    content = result.content["content"]
    assert content[0]["type"] == "bulletList"
    assert len(content[0]["content"]) == 2
    assert content[1]["type"] == "paragraph"


def test_numbered_list_items_become_an_ordered_list():
    doc = docx.Document()
    doc.add_paragraph("One", style="List Number")
    doc.add_paragraph("Two", style="List Number")

    result = import_docx(_bytes(doc))

    assert result.content["content"][0]["type"] == "orderedList"
    assert len(result.content["content"][0]["content"]) == 2


def test_a_bullet_list_and_a_numbered_list_do_not_merge():
    doc = docx.Document()
    doc.add_paragraph("Bullet", style="List Bullet")
    doc.add_paragraph("Number", style="List Number")

    result = import_docx(_bytes(doc))

    types = [n["type"] for n in result.content["content"]]
    assert types == ["bulletList", "orderedList"]


# ---------------------------------------------------------------- styles


def test_quote_style_becomes_a_blockquote():
    doc = docx.Document()
    doc.add_paragraph("A thing someone said.", style="Quote")

    result = import_docx(_bytes(doc))

    assert result.content["content"][0]["type"] == "blockquote"


def test_title_and_subtitle_styles_carry_their_style_id():
    doc = docx.Document()
    doc.add_paragraph("My Document", style="Title")
    doc.add_paragraph("A subtitle", style="Subtitle")

    result = import_docx(_bytes(doc))

    content = result.content["content"]
    assert content[0]["attrs"]["styleId"] == "title"
    assert content[1]["attrs"]["styleId"] == "subtitle"


def test_a_custom_style_falls_back_to_normal_and_is_reported():
    doc = docx.Document()
    doc.styles.add_style("Pull Quote", WD_STYLE_TYPE.PARAGRAPH)
    doc.add_paragraph("A highlighted line.", style="Pull Quote")

    result = import_docx(_bytes(doc))

    node = result.content["content"][0]
    assert node["type"] == "paragraph"
    assert "styleId" not in node["attrs"]
    issue = _issue(result, "custom_style")
    assert issue is not None
    assert issue.count == 1
    assert "Pull Quote" in issue.detail


def test_normal_and_body_text_styles_are_not_reported():
    doc = docx.Document()
    doc.add_paragraph("Plain.", style="Normal")

    result = import_docx(_bytes(doc))

    assert _issue(result, "custom_style") is None


# ----------------------------------------------------------------- tables


def test_a_table_becomes_rows_and_cells():
    doc = docx.Document()
    table = doc.add_table(rows=2, cols=2)
    table.cell(0, 0).paragraphs[0].add_run("A")
    table.cell(0, 1).paragraphs[0].add_run("B")
    table.cell(1, 0).paragraphs[0].add_run("C")
    table.cell(1, 1).paragraphs[0].add_run("D")

    result = import_docx(_bytes(doc))

    node = result.content["content"][0]
    assert node["type"] == "table"
    assert len(node["content"]) == 2
    assert all(len(row["content"]) == 2 for row in node["content"])
    first_cell = node["content"][0]["content"][0]
    assert first_cell["type"] == "tableCell"
    assert first_cell["attrs"] == {"colspan": 1, "rowspan": 1, "colwidth": None}


def test_a_row_marked_as_a_header_row_becomes_table_headers():
    doc = docx.Document()
    table = doc.add_table(rows=2, cols=1)
    tr_pr = etree.SubElement(table.rows[0]._tr, qn("w:trPr"))
    etree.SubElement(tr_pr, qn("w:tblHeader"))

    result = import_docx(_bytes(doc))

    rows = result.content["content"][0]["content"]
    assert rows[0]["content"][0]["type"] == "tableHeader"
    assert rows[1]["content"][0]["type"] == "tableCell"


def test_an_empty_table_cell_still_holds_a_paragraph():
    doc = docx.Document()
    doc.add_table(rows=1, cols=1)

    result = import_docx(_bytes(doc))

    cell = result.content["content"][0]["content"][0]["content"][0]
    assert cell["content"] == [{"type": "paragraph", "attrs": {"textAlign": None}}]


# ------------------------------------------------------------------- links


def test_a_hyperlink_becomes_a_link_mark():
    doc = docx.Document()
    p = doc.add_paragraph("See ")
    _add_hyperlink(p, "https://example.com/report", "the report")

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    linked = next(r for r in runs if r["text"] == "the report")
    assert linked["marks"] == [{"type": "link", "attrs": {"href": "https://example.com/report"}}]


def test_an_unsafe_link_scheme_is_kept_as_text_and_reported():
    doc = docx.Document()
    p = doc.add_paragraph()
    _add_hyperlink(p, "javascript:alert(1)", "click me")

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    kept = next(r for r in runs if r["text"] == "click me")
    assert "marks" not in kept
    issue = _issue(result, "unsafe_link")
    assert issue is not None and issue.count == 1


# ---------------------------------------------------------------- footnotes


def test_a_footnote_is_kept_as_bracketed_text_and_reported():
    doc = docx.Document()
    p = doc.add_paragraph("A claim that needs support")
    _add_footnote(doc, p, 1, "Smith, 2019.")
    _flush_footnotes(doc)

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    note_text = runs[-1]["text"]
    assert "Smith, 2019." in note_text
    assert "1" in note_text
    issue = _issue(result, "footnotes")
    assert issue is not None
    assert issue.count == 1
    assert "not supported" in issue.detail.lower()


def test_several_footnotes_number_in_order_and_are_one_report_row():
    doc = docx.Document()
    p1 = doc.add_paragraph("First claim")
    _add_footnote(doc, p1, 1, "Note one.")
    p2 = doc.add_paragraph("Second claim")
    _add_footnote(doc, p2, 2, "Note two.")
    _flush_footnotes(doc)

    result = import_docx(_bytes(doc))

    first_note = result.content["content"][0]["content"][-1]["text"]
    second_note = result.content["content"][1]["content"][-1]["text"]
    assert "[1:" in first_note
    assert "[2:" in second_note
    issue = _issue(result, "footnotes")
    assert issue.count == 2


# ------------------------------------------------------------- page breaks


def test_a_page_break_becomes_its_own_node_between_paragraphs():
    doc = docx.Document()
    doc.add_paragraph("before")
    br_paragraph = doc.add_paragraph()
    _add_page_break_run(br_paragraph)
    doc.add_paragraph("after")

    result = import_docx(_bytes(doc))

    types = [n["type"] for n in result.content["content"]]
    assert types == ["paragraph", "pageBreak", "paragraph"]


# ------------------------------------------------------------------- images


def test_an_embedded_image_becomes_an_image_node_with_a_placeholder_src(tmp_path):
    from PIL import Image

    doc = docx.Document()
    doc.add_paragraph("before")
    image_path = tmp_path / "pixel.png"
    Image.new("RGB", (4, 4), color=(10, 20, 30)).save(image_path)
    doc.add_picture(str(image_path))
    doc.add_paragraph("after")

    result = import_docx(_bytes(doc))

    images = [n for n in result.content["content"] if n["type"] == "image"]
    assert len(images) == 1
    assert images[0]["attrs"]["src"].startswith("pending-image:")
    assert len(result.images) == 1
    pending = result.images[0]
    assert pending.placeholder == images[0]["attrs"]["src"]
    assert pending.content_type == "image/png"
    assert pending.data  # the real bytes, not a copy of the placeholder


def test_more_than_the_image_limit_are_left_out_and_reported(tmp_path):
    from PIL import Image

    doc = docx.Document()
    image_path = tmp_path / "pixel.png"
    Image.new("RGB", (2, 2), color=(1, 2, 3)).save(image_path)
    for _ in range(MAX_IMAGES + 3):
        doc.add_picture(str(image_path))

    result = import_docx(_bytes(doc))

    assert len(result.images) == MAX_IMAGES
    issue = _issue(result, "images_over_limit")
    assert issue is not None
    assert issue.count == 3


# --------------------------------------------------------- content controls


def test_a_content_control_is_flattened_to_plain_text_and_reported():
    doc = docx.Document()
    p = doc.add_paragraph("Name: ")
    _add_content_control(p, "Ada Lovelace")

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    assert any(r["text"] == "Ada Lovelace" for r in runs)
    issue = _issue(result, "content_control")
    assert issue is not None and issue.count == 1


# ------------------------------------------------------------ header/footer


def test_header_and_footer_text_is_kept():
    doc = docx.Document()
    section = doc.sections[0]
    section.header.is_linked_to_previous = False
    section.header.paragraphs[0].text = "Acme Quarterly Report"
    section.footer.is_linked_to_previous = False
    section.footer.paragraphs[0].text = "Confidential"
    doc.add_paragraph("Body text")

    result = import_docx(_bytes(doc))

    hf = result.header_footer
    assert hf is not None
    assert hf.header.left[0].text == "Acme Quarterly Report"
    assert hf.footer.left[0].text == "Confidential"


def test_no_header_or_footer_set_up_gives_none():
    doc = docx.Document()
    doc.add_paragraph("Body text")

    result = import_docx(_bytes(doc))

    assert result.header_footer is None


def test_tabs_in_a_header_split_it_into_left_center_right():
    doc = docx.Document()
    section = doc.sections[0]
    section.header.is_linked_to_previous = False
    section.header.paragraphs[0].text = "Left\tCenter\tRight"

    result = import_docx(_bytes(doc))

    header = result.header_footer.header
    assert header.left[0].text == "Left"
    assert header.center[0].text == "Center"
    assert header.right[0].text == "Right"


def test_a_bold_run_in_a_header_keeps_its_mark():
    doc = docx.Document()
    section = doc.sections[0]
    section.header.is_linked_to_previous = False
    run = section.header.paragraphs[0].add_run("Confidential")
    run.bold = True

    result = import_docx(_bytes(doc))

    node = result.header_footer.header.left[0]
    assert node.marks and node.marks[0].type == "bold"


def test_a_field_in_the_body_comes_in_as_its_cached_text_and_is_reported():
    doc = docx.Document()
    p = doc.add_paragraph("Page ")
    _add_field(p)

    result = import_docx(_bytes(doc))

    runs = result.content["content"][0]["content"]
    assert any(r["text"] == "3" for r in runs)
    issue = _issue(result, "calculated_fields")
    assert issue is not None


# -------------------------------------------------------------------- empty


def test_an_entirely_blank_document_still_has_one_paragraph():
    doc = docx.Document()

    result = import_docx(_bytes(doc))

    assert result.content == {"type": "doc", "content": [{"type": "paragraph", "attrs": {"textAlign": None}}]}


# ------------------------------------------------------- image placeholders


def test_apply_image_results_substitutes_the_real_url():
    content = {
        "type": "doc",
        "content": [
            {"type": "paragraph", "attrs": {"textAlign": None}},
            {"type": "image", "attrs": {"src": "pending-image:abc", "alt": None, "title": None}},
        ],
    }

    result = apply_image_results(content, {"pending-image:abc": "/api/v1/documents/1/attachments/2/raw"})

    assert result["content"][1]["attrs"]["src"] == "/api/v1/documents/1/attachments/2/raw"
    # The input is untouched -- a pure rebuild, not a mutation.
    assert content["content"][1]["attrs"]["src"] == "pending-image:abc"


def test_apply_image_results_drops_the_node_on_a_failed_upload():
    content = {
        "type": "doc",
        "content": [
            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "before"}]},
            {"type": "image", "attrs": {"src": "pending-image:abc", "alt": None, "title": None}},
            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "after"}]},
        ],
    }

    result = apply_image_results(content, {"pending-image:abc": None})

    types = [n["type"] for n in result["content"]]
    assert types == ["paragraph", "paragraph"]


def test_apply_image_results_finds_an_image_inside_a_table_cell():
    content = {
        "type": "doc",
        "content": [
            {
                "type": "table",
                "content": [
                    {
                        "type": "tableRow",
                        "content": [
                            {
                                "type": "tableCell",
                                "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                                "content": [
                                    {"type": "image", "attrs": {"src": "pending-image:x", "alt": None, "title": None}}
                                ],
                            }
                        ],
                    }
                ],
            }
        ],
    }

    result = apply_image_results(content, {"pending-image:x": "/raw/1"})

    cell = result["content"][0]["content"][0]["content"][0]
    assert cell["content"][0]["attrs"]["src"] == "/raw/1"


# ---------------------------------------------------------------- failures


def test_an_empty_file_is_rejected():
    with pytest.raises(ValidationError):
        import_docx(b"")


def test_a_file_that_is_not_a_docx_at_all_is_rejected():
    with pytest.raises(ValidationError):
        import_docx(b"this is not a zip file, let alone a docx")


def test_a_file_over_the_size_limit_is_rejected():
    from app.utils.docx_import import MAX_BYTES

    with pytest.raises(ValidationError):
        import_docx(b"x" * (MAX_BYTES + 1))
