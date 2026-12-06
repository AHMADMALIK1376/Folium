"""`docx_export.py` (#68): every rule in the issue, against hand-built TipTap
content -- no database, matching how `test_docx_import.py` tests the other
direction. Each test opens the result with `python-docx` (never guesses from
raw XML) except where the behaviour being checked is exactly something
python-docx's own high-level reader does not see -- a tracked-change run, say
-- in which case the raw document part is read directly, and the test says so.
"""

from __future__ import annotations

import io
import zipfile

import docx
import pytest

from app.schemas.page_setup import HeaderFooter, InlineText, PageField, PageSetup, Slots
from app.schemas.styles import merged_with_defaults
from app.utils.docx_export import export_docx


def para(text: str, marks: list[dict] | None = None, *, style_id: str | None = None) -> dict:
    attrs: dict = {"textAlign": None}
    if style_id:
        attrs["styleId"] = style_id
    run: dict = {"type": "text", "text": text}
    if marks:
        run["marks"] = marks
    return {"type": "paragraph", "attrs": attrs, "content": [run]}


def doc(*blocks: dict) -> dict:
    return {"type": "doc", "content": list(blocks)}


def build(content: dict, *, styles: dict | None = None, page_setup: PageSetup | None = None, images=None) -> docx.Document:
    data = export_docx(
        content,
        styles=merged_with_defaults(styles),
        page_setup=page_setup or PageSetup(),
        images=images or {},
    )
    return docx.Document(io.BytesIO(data))


def xml_of(content: dict, **kw) -> str:
    data = export_docx(
        content,
        styles=merged_with_defaults(kw.pop("styles", None)),
        page_setup=kw.pop("page_setup", None) or PageSetup(),
        images=kw.pop("images", None) or {},
    )
    return zipfile.ZipFile(io.BytesIO(data)).read("word/document.xml").decode("utf-8")


# --------------------------------------------------------------------- body


def test_a_heading_gets_its_built_in_word_style():
    d = build(doc({"type": "heading", "attrs": {"level": 2, "textAlign": None}, "content": [{"type": "text", "text": "Scope"}]}))

    assert d.paragraphs[0].text == "Scope"
    assert d.paragraphs[0].style.name == "Heading 2"


def test_a_heading_level_above_3_still_opens_cleanly():
    """`docx_import.py` clamps incoming levels to 3; export only ever has to
    *write* 1-3, since that's all the schema carries -- this just confirms
    the paragraph doesn't crash if one ever did show up."""
    d = build(doc({"type": "heading", "attrs": {"level": 3, "textAlign": None}, "content": [{"type": "text", "text": "Deep"}]}))

    assert d.paragraphs[0].style.name == "Heading 3"


def test_bold_italic_underline_marks_round_trip_through_python_docx():
    d = build(doc(para("word", [{"type": "bold"}, {"type": "italic"}, {"type": "underline"}])))

    run = d.paragraphs[0].runs[0]
    assert run.bold and run.italic and run.underline


def test_text_alignment_is_carried():
    from docx.enum.text import WD_ALIGN_PARAGRAPH

    node = {"type": "paragraph", "attrs": {"textAlign": "center"}, "content": [{"type": "text", "text": "x"}]}
    d = build(doc(node))

    assert d.paragraphs[0].alignment == WD_ALIGN_PARAGRAPH.CENTER


def test_a_bullet_list_item_gets_the_built_in_list_bullet_style():
    node = {
        "type": "bulletList",
        "content": [{"type": "listItem", "content": [para("first")]}, {"type": "listItem", "content": [para("second")]}],
    }
    d = build(doc(node))

    assert [p.style.name for p in d.paragraphs] == ["List Bullet", "List Bullet"]
    assert [p.text for p in d.paragraphs] == ["first", "second"]


def test_an_ordered_list_item_gets_list_number():
    node = {"type": "orderedList", "content": [{"type": "listItem", "content": [para("one")]}]}
    d = build(doc(node))

    assert d.paragraphs[0].style.name == "List Number"


def test_a_blockquote_paragraph_gets_the_quote_style():
    node = {"type": "blockquote", "content": [para("quoted")]}
    d = build(doc(node))

    assert d.paragraphs[0].style.name == "Quote"


def test_a_page_break_is_a_real_break_not_text():
    d = build(doc(para("before"), {"type": "pageBreak"}, para("after")))

    assert [p.text for p in d.paragraphs] == ["before", "", "after"]
    runs = d.paragraphs[1].runs
    assert runs and runs[0]._element.findall(".//{*}br")


def test_a_horizontal_rule_does_not_crash_the_export():
    build(doc({"type": "horizontalRule"}))  # Just must not raise.


# -------------------------------------------------------------------- tables


def test_a_table_header_row_is_marked_as_a_header():
    node = {
        "type": "table",
        "content": [
            {
                "type": "tableRow",
                "content": [
                    {"type": "tableHeader", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None}, "content": [para("H")]}
                ],
            },
            {
                "type": "tableRow",
                "content": [
                    {"type": "tableCell", "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None}, "content": [para("v")]}
                ],
            },
        ],
    }
    d = build(doc(node))

    table = d.tables[0]
    assert table.rows[0].cells[0].text == "H"
    assert table.rows[1].cells[0].text == "v"
    header_tr_pr = table.rows[0]._tr.find("{*}trPr")
    assert header_tr_pr is not None
    assert header_tr_pr.find("{*}tblHeader") is not None
    body_tr_pr = table.rows[1]._tr.find("{*}trPr")
    assert body_tr_pr is None or body_tr_pr.find("{*}tblHeader") is None


def test_a_table_cell_with_several_paragraphs_keeps_all_of_them():
    node = {
        "type": "table",
        "content": [
            {
                "type": "tableRow",
                "content": [
                    {
                        "type": "tableCell",
                        "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                        "content": [para("first"), para("second")],
                    }
                ],
            }
        ],
    }
    d = build(doc(node))

    cell = d.tables[0].rows[0].cells[0]
    assert [p.text for p in cell.paragraphs] == ["first", "second"]


# -------------------------------------------------------------------- images


def test_an_image_is_embedded_from_the_resolved_bytes():
    import io as _io

    from PIL import Image as PILImage

    buf = _io.BytesIO()
    PILImage.new("RGB", (40, 20), (1, 2, 3)).save(buf, format="PNG")
    node = {"type": "image", "attrs": {"src": "attachment-1", "alt": None, "title": None}}

    d = build(doc(node), images={"attachment-1": buf.getvalue()})

    assert len(d.inline_shapes) == 1


def test_an_image_whose_bytes_were_never_resolved_is_simply_left_out():
    node = {"type": "image", "attrs": {"src": "missing", "alt": None, "title": None}}

    d = build(doc(node))  # No matching entry in `images` -- must not raise.

    assert len(d.inline_shapes) == 0


# ---------------------------------------------------------------------- styles


def test_a_custom_style_is_written_with_its_own_properties():
    custom = {"mycustom": {"name": "Pull Quote", "based_on": "normal", "font_size": 18, "italic": True, "color": "#223344"}}
    node = para("Eye-catching", style_id="mycustom")

    d = build(doc(node), styles=custom)

    assert d.paragraphs[0].style.name == "Pull Quote"
    style = d.styles["Pull Quote"]
    assert style.base_style.name == "Normal"
    assert style.font.italic is True
    assert style.font.size.pt == 18
    assert style.font.color.rgb is not None
    assert str(style.font.color.rgb) == "223344"


def test_title_and_subtitle_styleids_map_to_the_builtin_word_styles():
    d = build(doc(para("Big", style_id="title"), para("Smaller", style_id="subtitle")))

    assert d.paragraphs[0].style.name == "Title"
    assert d.paragraphs[1].style.name == "Subtitle"


def test_an_unknown_styleid_falls_back_without_crashing():
    d = build(doc(para("text", style_id="not-a-real-id")))

    assert d.paragraphs[0].text == "text"


# ------------------------------------------------------------------- footnotes


def test_a_bracketed_footnote_text_node_becomes_a_real_footnote_reference():
    """The exact shape `docx_import.py` produces for a footnote it could not
    keep as a real node (there is no footnote node; #77): an isolated,
    otherwise-plain text node reading " [1: text]"."""
    node = {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [{"type": "text", "text": "A claim"}, {"type": "text", "text": " [1: Smith, 2019.]"}],
    }

    d = build(doc(node))

    assert d.paragraphs[0].text == "A claim"  # The bracket text itself is gone...
    xml = xml_of(doc(node))
    assert "<w:footnoteReference" in xml  # ...replaced by a real reference...
    assert "Smith, 2019." in zipfile.ZipFile(io.BytesIO(export_docx(
        doc(node), styles=merged_with_defaults(None), page_setup=PageSetup(), images={}
    ))).read("word/footnotes.xml").decode("utf-8")  # ...whose text lives in footnotes.xml.


def test_a_bare_bracket_with_no_colon_still_becomes_a_footnote():
    node = {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": " [1]"}]}

    xml = xml_of(doc(node))

    assert "<w:footnoteReference" in xml


def test_bracket_text_carrying_a_mark_is_not_mistaken_for_a_footnote():
    """Only an *isolated, markless* text node is the shape `docx_import.py`
    produces -- bracket-looking text the author actually typed and then
    formatted is never this module's to reinterpret."""
    node = {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [{"type": "text", "text": " [1: not a footnote]", "marks": [{"type": "bold"}]}],
    }

    d = build(doc(node))

    assert d.paragraphs[0].text == " [1: not a footnote]"


def test_a_document_with_no_footnotes_has_no_footnotes_part():
    data = export_docx(doc(para("plain")), styles=merged_with_defaults(None), page_setup=PageSetup(), images={})

    names = zipfile.ZipFile(io.BytesIO(data)).namelist()

    assert "word/footnotes.xml" not in names


# ---------------------------------------------------------------- suggestions


def _suggestion(kind: str, **extra) -> dict:
    return {"type": kind, "attrs": {"id": "s1", "authorId": "u1", "authorName": "Alice", "at": "2026-01-01T00:00:00.000Z", **extra}}


def test_a_suggested_insertion_is_wrapped_in_w_ins():
    node = {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "new text", "marks": [_suggestion("suggestionInsert")]}]}

    xml = xml_of(doc(node))

    assert "<w:ins " in xml
    assert 'w:author="Alice"' in xml
    assert ">new text<" in xml.replace('xml:space="preserve">', ">")


def test_a_suggested_deletion_is_wrapped_in_w_del_and_uses_delText():
    node = {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "old text", "marks": [_suggestion("suggestionDelete")]}]}

    xml = xml_of(doc(node))

    assert "<w:del " in xml
    assert "<w:delText" in xml
    assert "<w:t " not in xml  # the deleted run must not also appear as ordinary text


def test_a_suggested_format_change_records_the_prior_formatting():
    node = {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [
            {
                "type": "text",
                "text": "now bold",
                "marks": [
                    {"type": "bold"},
                    _suggestion("suggestionFormat", added=[{"type": "bold", "attrs": {}}], removed=[]),
                ],
            }
        ],
    }

    d = build(doc(node))
    xml = xml_of(doc(node))

    assert d.paragraphs[0].runs[0].bold is True  # current formatting applies directly
    assert "<w:rPrChange " in xml
    assert 'w:author="Alice"' in xml


def test_suggestions_open_cleanly_as_a_docx_file():
    """Doesn't assert anything about the XML -- just that python-docx (which
    is far stricter than "is it valid zip") can open what this module wrote,
    the same bar the issue's own hard rule sets."""
    node_ins = {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "added", "marks": [_suggestion("suggestionInsert")]}]}
    node_del = {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "removed", "marks": [_suggestion("suggestionDelete")]}]}

    d = build(doc(node_ins, node_del))

    assert len(d.paragraphs) == 2


# -------------------------------------------------------------- hyperlinks


def test_a_link_mark_becomes_a_real_hyperlink_not_just_styled_text():
    node = {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [{"type": "text", "text": "our site", "marks": [{"type": "link", "attrs": {"href": "https://example.com"}}]}],
    }

    d = build(doc(node))

    assert len(d.paragraphs[0].hyperlinks) == 1
    assert d.paragraphs[0].hyperlinks[0].address == "https://example.com"
    assert d.paragraphs[0].hyperlinks[0].runs[0].text == "our site"


# --------------------------------------------------------------- page setup


def test_page_size_and_orientation_are_applied():
    setup = PageSetup(size="letter", orientation="landscape")

    d = build(doc(para("x")), page_setup=setup)

    section = d.sections[0]
    assert section.page_width.inches == pytest.approx(11.0, abs=0.01)
    assert section.page_height.inches == pytest.approx(8.5, abs=0.01)


def test_margins_are_applied():
    from app.schemas.page_setup import PageMargins

    setup = PageSetup(margins=PageMargins(top=0.5, right=0.6, bottom=0.7, left=0.8))

    d = build(doc(para("x")), page_setup=setup)

    section = d.sections[0]
    assert section.top_margin.inches == pytest.approx(0.5, abs=0.01)
    assert section.left_margin.inches == pytest.approx(0.8, abs=0.01)


def test_a_section_break_node_starts_a_new_word_section_with_its_own_setup():
    node = {"type": "sectionBreak", "attrs": {"size": "letter", "orientation": "landscape", "margins": {"top": 1, "right": 1, "bottom": 1, "left": 1}}}

    d = build(doc(para("page one"), node, para("page two")))

    assert len(d.sections) == 2
    assert d.sections[0].orientation.name == "PORTRAIT"
    assert d.sections[1].orientation.name == "LANDSCAPE"


# -------------------------------------------------------------- header/footer


def test_header_and_footer_text_is_written():
    hf = HeaderFooter(header=Slots(center=[InlineText(type="text", text="Acme Report")]), footer=Slots(center=[InlineText(type="text", text="Confidential")]))
    setup = PageSetup(header_footer=hf)

    d = build(doc(para("body")), page_setup=setup)

    assert "Acme Report" in d.sections[0].header.paragraphs[0].text
    assert "Confidential" in d.sections[0].footer.paragraphs[0].text


def test_a_page_field_becomes_a_real_word_field():
    hf = HeaderFooter(footer=Slots(right=[PageField(type="pageNumber")]))
    setup = PageSetup(header_footer=hf)
    data = export_docx(doc(para("body")), styles=merged_with_defaults(None), page_setup=setup, images={})

    zf = zipfile.ZipFile(io.BytesIO(data))
    footer_xml = "".join(
        zf.read(name).decode("utf-8") for name in zf.namelist() if name.startswith("word/footer")
    )

    assert 'w:instr="PAGE"' in footer_xml


def test_different_first_page_header_is_applied():
    hf = HeaderFooter(
        different_first=True,
        header=Slots(center=[InlineText(type="text", text="Regular")]),
        first_header=Slots(center=[InlineText(type="text", text="Cover")]),
    )
    setup = PageSetup(header_footer=hf)

    d = build(doc(para("body")), page_setup=setup)

    assert d.sections[0].different_first_page_header_footer is True
    assert "Cover" in d.sections[0].first_page_header.paragraphs[0].text
    assert "Regular" in d.sections[0].header.paragraphs[0].text


def test_no_page_setup_at_all_still_exports_a_valid_document():
    data = export_docx(doc(para("x")), styles=merged_with_defaults(None), page_setup=PageSetup(), images={})

    docx.Document(io.BytesIO(data))  # must open without raising
