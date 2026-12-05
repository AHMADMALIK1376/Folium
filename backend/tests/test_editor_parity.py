"""The test that stops Phase 6-i's bug happening again.

`StarterKit` enabled blockquote and codeBlock from Phase 1. The converter handled
four block types and skipped everything else in silence, so a document whose body
was a quote exported as an empty file — for months, past a definition of done
that included "an empty document still exports something".

Nothing was wrong with the code that could be seen by reading it. What was
missing was anything asserting that the editor's schema and the converter agree.
This is that assertion, and it is deliberately structural rather than a list of
examples: it reads the shared contract in editor-schema.json, so enabling a new
extension fails here until someone decides what export should do with it.

The other half of the loop lives in
frontend/src/components/editor/editorSchema.test.ts, which asserts the editor
really does produce exactly the names in that file.
"""

import json
from pathlib import Path

import pytest

from app.utils.import_file import doc_to_markdown, markdown_to_doc

SCHEMA = json.loads((Path(__file__).resolve().parents[2] / "editor-schema.json").read_text("utf-8"))
EXCLUDED = SCHEMA["excluded"]
LOSSY = SCHEMA["lossy"]

NODE_SAMPLES: dict[str, dict] = {
    # It stores nothing: the entries are read out of the document each time it
    # renders. That is exactly why a bare marker round-trips it.
    "tableOfContents": {"type": "tableOfContents"},
    # Numbered by counting, not by a stored value -- #78, captions.ts/caption.py
    # style note in import_file.py. The kind decides the label ("Figure"/"Table");
    # the number is never written to either the node or the Markdown marker.
    "caption": {
        "type": "caption",
        "attrs": {"kind": "figure"},
        "content": [{"type": "text", "text": "Pipeline overview"}],
    },
    "listOfCaptions": {"type": "listOfCaptions", "attrs": {"kind": "figure"}},
    "pageBreak": {"type": "pageBreak"},
    "sectionBreak": {
        "type": "sectionBreak",
        "attrs": {
            "size": "letter",
            "orientation": "landscape",
            "margins": {"top": 0.5, "right": 0.75, "bottom": 1, "left": 1.25},
        },
    },
    "paragraph": {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Body"}]},
    "heading": {
        "type": "heading",
        "attrs": {"level": 2, "textAlign": None},
        "content": [{"type": "text", "text": "Title"}],
    },
    "bulletList": {
        "type": "bulletList",
        "content": [
            {
                "type": "listItem",
                "content": [
                    {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Item"}]}
                ],
            }
        ],
    },
    "orderedList": {
        "type": "orderedList",
        "content": [
            {
                "type": "listItem",
                "content": [
                    {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Item"}]}
                ],
            }
        ],
    },
    "blockquote": {
        "type": "blockquote",
        "content": [{"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Quoted"}]}],
    },
    # `attrs` is not decoration: TipTap's codeBlock always carries a language
    # attribute, null when unset, so a sample without one is not a document the
    # editor could ever produce.
    "codeBlock": {
        "type": "codeBlock",
        "attrs": {"language": None},
        "content": [{"type": "text", "text": "print(1)"}],
    },
    "horizontalRule": {"type": "horizontalRule"},
    "image": {
        "type": "image",
        "attrs": {
            "src": "/api/v1/documents/abc/attachments/def/raw",
            "alt": "A diagram",
            "title": None,
        },
    },
    "hardBreak": {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [
            {"type": "text", "text": "one"},
            {"type": "hardBreak"},
            {"type": "text", "text": "two"},
        ],
    },
    "table": {
        "type": "table",
        "content": [
            {
                "type": "tableRow",
                "content": [
                    {
                        "type": "tableHeader",
                        "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                        "content": [
                            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Name"}]}
                        ],
                    },
                    {
                        "type": "tableHeader",
                        "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                        "content": [
                            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Role"}]}
                        ],
                    },
                ],
            },
            {
                "type": "tableRow",
                "content": [
                    {
                        "type": "tableCell",
                        "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                        "content": [
                            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Ana"}]}
                        ],
                    },
                    {
                        "type": "tableCell",
                        "attrs": {"colspan": 1, "rowspan": 1, "colwidth": None},
                        "content": [
                            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Lead"}]}
                        ],
                    },
                ],
            },
        ],
    },
    "taskList": {
        "type": "taskList",
        "content": [
            {
                "type": "taskItem",
                "attrs": {"checked": False},
                "content": [
                    {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Buy milk"}]}
                ],
            },
            {
                "type": "taskItem",
                "attrs": {"checked": True},
                "content": [
                    {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Done already"}]}
                ],
            },
        ],
    },
}

def _marked(name: str, attrs: dict | None = None) -> dict:
    mark: dict = {"type": name}
    if attrs:
        mark["attrs"] = attrs
    return {
        "type": "paragraph",
        "attrs": {"textAlign": None},
        "content": [{"type": "text", "text": "marked", "marks": [mark]}],
    }


# A link without an href is not a link, so the generic sample cannot cover it.
# A bookmark without a name is not a bookmark either -- nothing can point at it.
MARK_ATTRS: dict[str, dict] = {
    "link": {"href": "https://example.com"},
    "bookmark": {"name": "methods"},
}

MARK_SAMPLES: dict[str, dict] = {
    name: _marked(name, MARK_ATTRS.get(name)) for name in SCHEMA["marks"]
}


def _convertible(name: str) -> bool:
    return name not in EXCLUDED


@pytest.mark.parametrize("name", SCHEMA["nodes"])
def test_every_node_is_converted_or_explicitly_excluded(name):
    if not _convertible(name):
        assert EXCLUDED[name], f"{name} is excluded but gives no reason"
        return

    assert name in NODE_SAMPLES, (
        f"{name!r} is in the editor's schema but this test has no sample for it. "
        "Add one, then make doc_to_markdown handle it — or add it to `excluded` "
        "in editor-schema.json with a reason."
    )

    result = doc_to_markdown({"type": "doc", "content": [NODE_SAMPLES[name]]})

    # The original bug in one line: a blockquote produced "" and nobody noticed.
    assert result.strip() != "", f"{name} exports as nothing — its content is being dropped"


@pytest.mark.parametrize("name", SCHEMA["marks"])
def test_every_mark_survives_export(name):
    if not _convertible(name) or name in LOSSY:
        return

    result = doc_to_markdown({"type": "doc", "content": [MARK_SAMPLES[name]]})

    assert "marked" in result, f"{name} lost its text"
    assert result.strip() != "marked", (
        f"{name} exports as bare text — the formatting is silently dropped"
    )


@pytest.mark.parametrize("name", [n for n in SCHEMA["nodes"] if n not in EXCLUDED])
def test_every_node_survives_a_round_trip(name):
    """Export then re-import must reproduce the document.

    Stronger than "exports as something": a blockquote that exported as a plain
    paragraph would pass the test above and still lose the quote.
    """
    original = {"type": "doc", "content": [NODE_SAMPLES[name]]}

    assert markdown_to_doc(doc_to_markdown(original)) == original, (
        f"{name} does not survive export and re-import"
    )


@pytest.mark.parametrize("name", [m for m in SCHEMA["marks"] if m not in LOSSY])
def test_every_mark_survives_a_round_trip(name):
    original = {"type": "doc", "content": [MARK_SAMPLES[name]]}

    assert markdown_to_doc(doc_to_markdown(original)) == original, (
        f"{name} does not survive export and re-import"
    )


# --- Combined marks ---
#
# The gap that let bold+italic corrupt a document for the life of the project:
# every test above applies exactly ONE mark, so no combination was ever
# exercised in either direction. `***important***` came back as the text
# "*important" carrying only bold — a character lost and a stray asterisk
# gained, in the author's prose.

# `bookmark` joins code and link here for the reason they are here: the generic
# pair builder applies marks with no attributes, and a bookmark with no name is
# not a bookmark any more than a link with no href is a link. Combining it is
# covered explicitly below instead.
COMBINABLE = [
    name
    for name in SCHEMA["marks"]
    if name not in ("code", "link", "bookmark") and name not in LOSSY
]

PAIRS = [(a, b) for i, a in enumerate(COMBINABLE) for b in COMBINABLE[i + 1 :]]


def _combined(names: tuple[str, ...]) -> dict:
    return {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "important",
                        "marks": [{"type": name} for name in names],
                    }
                ],
            }
        ],
    }


@pytest.mark.parametrize("pair", PAIRS, ids=lambda p: "+".join(p))
def test_two_marks_together_survive_a_round_trip(pair):
    """The text and every mark, not one of them.

    Compared as a set: ProseMirror treats a node's marks as unordered, and the
    converters have no way to know the order the editor happened to store them
    in. Losing a mark, or leaving syntax stranded in the text, is the failure
    this catches.
    """
    original = _combined(pair)
    result = markdown_to_doc(doc_to_markdown(original))

    [node] = result["content"][0]["content"]

    assert node["text"] == "important", "syntax was left stranded in the text"
    assert {m["type"] for m in node.get("marks", [])} == set(pair)


def test_three_marks_together_survive_a_round_trip():
    original = _combined(("bold", "italic", "underline"))
    [node] = markdown_to_doc(doc_to_markdown(original))["content"][0]["content"]

    assert node["text"] == "important"
    assert {m["type"] for m in node.get("marks", [])} == {"bold", "italic", "underline"}


def test_a_bookmark_can_also_be_bold():
    """Naming a passage must not cost it its formatting.

    The generic pair test cannot cover this — it builds marks without
    attributes — so the combination is asserted here, the same way a bold link
    is below.
    """
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "important",
                        "marks": [
                            {"type": "bold"},
                            {"type": "bookmark", "attrs": {"name": "methods"}},
                        ],
                    }
                ],
            }
        ],
    }

    [node] = markdown_to_doc(doc_to_markdown(original))["content"][0]["content"]

    assert node["text"] == "important"
    assert {m["type"] for m in node["marks"]} == {"bold", "bookmark"}
    assert next(m for m in node["marks"] if m["type"] == "bookmark")["attrs"]["name"] == (
        "methods"
    )


def test_an_unnamed_bookmark_keeps_its_words():
    """The mark goes, the sentence stays.

    Nothing can point at a bookmark with no name, so it is not one. Dropping the
    author's text along with it would be a second fault on top of the first —
    the same policy an unsafe link href gets.
    """
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {"type": "text", "text": "still here", "marks": [{"type": "bookmark"}]}
                ],
            }
        ],
    }

    [node] = markdown_to_doc(doc_to_markdown(original))["content"][0]["content"]

    assert node["text"] == "still here"
    assert "bookmark" not in {m["type"] for m in node.get("marks", [])}


def test_a_cross_reference_is_just_a_link():
    """The reason cross-references cost the schema nothing.

    A reference to a bookmark is a link whose href is "#name". It needs no mark
    of its own, and it already exports correctly, because that is what a link
    does.
    """
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "see Methods",
                        "marks": [{"type": "link", "attrs": {"href": "#methods"}}],
                    }
                ],
            }
        ],
    }

    exported = doc_to_markdown(original)

    assert "[see Methods](#methods)" in exported
    assert markdown_to_doc(exported) == original


def test_a_table_of_contents_round_trips_as_a_marker():
    original = {
        "type": "doc",
        "content": [
            {"type": "tableOfContents"},
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [{"type": "text", "text": "After the contents"}],
            },
        ],
    }

    exported = doc_to_markdown(original)

    # The marker markdown-toc already uses, so the file reads as ordinary
    # Markdown to the tools people have.
    assert "<!-- toc -->" in exported
    assert markdown_to_doc(exported) == original


def test_a_figure_caption_round_trips_with_its_words():
    original = {
        "type": "doc",
        "content": [
            {
                "type": "image",
                "attrs": {"src": "/api/v1/documents/abc/attachments/def/raw", "alt": None, "title": None},
            },
            {
                "type": "caption",
                "attrs": {"kind": "figure"},
                "content": [{"type": "text", "text": "The ingestion pipeline"}],
            },
        ],
    }

    exported = doc_to_markdown(original)

    assert "<!-- caption:figure -->The ingestion pipeline" in exported
    assert markdown_to_doc(exported) == original


def test_a_table_caption_keeps_its_own_count():
    """Figures and tables are numbered separately (#78's rule), so the Markdown
    marker names the kind and nothing else -- the number is never written, by
    either kind, and re-reading two captions of different kinds must not
    confuse one for the other."""
    original = {
        "type": "doc",
        "content": [
            {"type": "caption", "attrs": {"kind": "figure"}, "content": [{"type": "text", "text": "First figure"}]},
            {"type": "caption", "attrs": {"kind": "table"}, "content": [{"type": "text", "text": "First table"}]},
            {"type": "caption", "attrs": {"kind": "figure"}, "content": [{"type": "text", "text": "Second figure"}]},
        ],
    }

    exported = doc_to_markdown(original)

    assert exported.count("<!-- caption:figure -->") == 2
    assert exported.count("<!-- caption:table -->") == 1
    assert markdown_to_doc(exported) == original


def test_an_empty_caption_round_trips():
    """A caption just inserted, before anyone has typed into it."""
    original = {"type": "doc", "content": [{"type": "caption", "attrs": {"kind": "table"}, "content": []}]}

    exported = doc_to_markdown(original)

    assert "<!-- caption:table -->" in exported
    assert markdown_to_doc(exported) == original


def test_a_list_of_figures_and_a_list_of_tables_are_different_markers():
    original = {
        "type": "doc",
        "content": [
            {"type": "listOfCaptions", "attrs": {"kind": "figure"}},
            {"type": "listOfCaptions", "attrs": {"kind": "table"}},
        ],
    }

    exported = doc_to_markdown(original)

    assert "<!-- lof -->" in exported
    assert "<!-- lot -->" in exported
    assert markdown_to_doc(exported) == original


def test_a_page_break_round_trips_as_a_marker():
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [{"type": "text", "text": "Page one"}],
            },
            {"type": "pageBreak"},
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [{"type": "text", "text": "Page two"}],
            },
        ],
    }

    exported = doc_to_markdown(original)

    # A comment, so the file reads as ordinary Markdown anywhere else and the
    # break is invisible there rather than a stray symbol.
    assert "<!-- pagebreak -->" in exported
    assert markdown_to_doc(exported) == original


def test_a_section_break_round_trips_with_its_setup():
    original = {
        "type": "doc",
        "content": [
            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Report"}]},
            {
                "type": "sectionBreak",
                "attrs": {
                    "size": "a4",
                    "orientation": "landscape",
                    "margins": {"top": 1, "right": 0.5, "bottom": 1, "left": 0.5},
                },
            },
            {"type": "paragraph", "attrs": {"textAlign": None}, "content": [{"type": "text", "text": "Wide table"}]},
        ],
    }

    exported = doc_to_markdown(original)

    assert "<!-- section: a4 landscape 1 0.5 1 0.5 -->" in exported
    assert markdown_to_doc(exported) == original


def test_a_section_marker_out_of_bounds_is_clamped():
    doc = markdown_to_doc("<!-- section: letter portrait 9 0 1 1 -->")
    assert doc["content"][0]["attrs"]["margins"] == {"top": 3, "right": 0, "bottom": 1, "left": 1}


def test_a_link_can_also_be_bold():
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "the docs",
                        "marks": [
                            {"type": "link", "attrs": {"href": "https://example.com"}},
                            {"type": "bold"},
                        ],
                    }
                ],
            }
        ],
    }

    [node] = markdown_to_doc(doc_to_markdown(original))["content"][0]["content"]

    assert node["text"] == "the docs"
    assert {m["type"] for m in node.get("marks", [])} == {"link", "bold"}


def test_code_is_never_combined_with_emphasis():
    """Deliberate: a backtick span's content is literal, so `**a**` inside one
    is code containing asterisks. Bold applied to a code span cannot be
    expressed in Markdown, and inventing a spelling would break the round trip
    in the other direction."""
    original = _combined(("code", "bold"))
    [node] = markdown_to_doc(doc_to_markdown(original))["content"][0]["content"]

    assert node["text"] == "important"
    assert {m["type"] for m in node.get("marks", [])} == {"code"}


# --- Formatting Markdown cannot carry ---
#
# Phase 9 changed the policy: colour, font and alignment are supported in the
# editor and accepted as lost on Markdown export, because Markdown has no
# spelling for any of them and TipTap JSON is the record of truth.
#
# The promise is therefore different, not absent. These must drop CLEANLY — the
# author's words survive, only the formatting goes. Silently mangling the text
# is the bug shape that bit three times in Phase 6, and it is what these catch.


@pytest.mark.parametrize("name", sorted(LOSSY))
def test_lossy_formatting_is_named_with_a_reason(name):
    assert LOSSY[name], f"{name} is listed as lossy but gives no reason"


def test_a_coloured_run_keeps_its_words():
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "important",
                        "marks": [
                            {"type": "textStyle", "attrs": {"color": "#d41f26"}},
                            {"type": "bold"},
                        ],
                    }
                ],
            }
        ],
    }

    exported = doc_to_markdown(original)
    [node] = markdown_to_doc(exported)["content"][0]["content"]

    # The colour is gone, which is the accepted trade.
    assert not any(m["type"] == "textStyle" for m in node.get("marks", []))
    # The words and every mark Markdown CAN carry are not.
    assert node["text"] == "important"
    assert {m["type"] for m in node.get("marks", [])} == {"bold"}
    assert "textStyle" not in exported and "color" not in exported


def test_a_sized_run_keeps_its_words():
    """Font size rides on textStyle, so it drops with it -- but only it."""
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "large and italic",
                        "marks": [
                            {"type": "textStyle", "attrs": {"fontSize": "24pt"}},
                            {"type": "italic"},
                        ],
                    }
                ],
            }
        ],
    }

    exported = doc_to_markdown(original)
    [node] = markdown_to_doc(exported)["content"][0]["content"]

    assert node["text"] == "large and italic"
    assert {m["type"] for m in node.get("marks", [])} == {"italic"}
    assert "24pt" not in exported and "font-size" not in exported


def test_a_coloured_highlight_keeps_its_words_and_its_mark():
    """The highlight survives; only which colour it was is lost.

    Different from colour and size, and worth its own test for that reason: the
    mark is not dropped here, so an assertion that merely checks the text
    survived would pass while the <mark> quietly disappeared.
    """
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None},
                "content": [
                    {
                        "type": "text",
                        "text": "worth marking",
                        "marks": [{"type": "highlight", "attrs": {"color": "#fef08a"}}],
                    }
                ],
            }
        ],
    }

    exported = doc_to_markdown(original)
    [node] = markdown_to_doc(exported)["content"][0]["content"]

    assert node["text"] == "worth marking"
    assert "highlight" in {m["type"] for m in node.get("marks", [])}
    assert "#fef08a" not in exported


def test_an_aligned_paragraph_keeps_its_words():
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": "center"},
                "content": [{"type": "text", "text": "centred text"}],
            }
        ],
    }

    result = markdown_to_doc(doc_to_markdown(original))

    assert result["content"][0]["content"][0]["text"] == "centred text"
    # Back to the default, not carrying a bogus value through.
    assert result["content"][0]["attrs"]["textAlign"] is None


def test_a_styled_paragraph_keeps_its_words_and_its_level():
    # Markdown has no paragraph styles: a Title is a paragraph and a styled H2
    # an H2 again — the words and the heading level survive, the style goes.
    original = {
        "type": "doc",
        "content": [
            {
                "type": "paragraph",
                "attrs": {"textAlign": None, "styleId": "title"},
                "content": [{"type": "text", "text": "Annual report"}],
            },
            {
                "type": "heading",
                "attrs": {"level": 2, "textAlign": None, "styleId": "appendix-heading"},
                "content": [{"type": "text", "text": "Appendix"}],
            },
        ],
    }

    back = markdown_to_doc(doc_to_markdown(original))["content"]

    assert back[0]["type"] == "paragraph"
    assert back[0]["content"][0]["text"] == "Annual report"
    assert back[1]["type"] == "heading"
    assert back[1]["attrs"]["level"] == 2
    assert back[1]["content"][0]["text"] == "Appendix"
