"""The issue's named scenario for #67: "Import each test document; open
banner report" -- run every fixture in the 30-document set
(tests/fixtures/docx/, built for #66) through the importer and check that
none of them raises, each produces a structurally valid TipTap document, and
the counts agree with the independently-built fidelity checker
(docx_fidelity.inventory), so the two don't quietly drift apart from each
other.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.utils.docx_fidelity import inventory
from app.utils.docx_import import import_docx

FIXTURES = sorted((Path(__file__).parent / "fixtures" / "docx").glob("*.docx"))


def _check_node(node: dict) -> None:
    assert isinstance(node, dict)
    assert isinstance(node.get("type"), str)
    content = node.get("content")
    if content is not None:
        assert isinstance(content, list)
        for child in content:
            _check_node(child)


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.name)
def test_every_fixture_imports_without_raising_and_is_well_formed(path: Path):
    result = import_docx(path.read_bytes())

    assert result.content["type"] == "doc"
    assert isinstance(result.content["content"], list)
    for node in result.content["content"]:
        _check_node(node)

    # Every report row is exactly what the issue's one rule asks for: a
    # reason, in the reader's words, never a bare count.
    for issue in result.issues:
        assert issue.count >= 1
        assert issue.detail

    if result.header_footer is not None:
        result.header_footer.model_dump()  # round-trips through pydantic


def test_the_whole_set_has_no_fixture_that_crashes_the_importer():
    assert len(FIXTURES) == 30  # test_docx_fixture_set.py owns this count; sanity here too
    for path in FIXTURES:
        import_docx(path.read_bytes())  # raises on failure


def test_footnote_and_image_counts_agree_with_the_fidelity_checker():
    """docx_fidelity.py (#66) and docx_import.py (#67) read the same files
    with the same library; if they disagree about how many footnotes or
    images a document has, one of them has a bug."""
    total_footnotes_expected = total_images_expected = 0
    total_footnotes_seen = total_images_seen = 0

    for path in FIXTURES:
        inv = inventory(path)
        total_footnotes_expected += inv["footnotes"]
        total_images_expected += inv["images"]

        result = import_docx(path.read_bytes())
        total_images_seen += len(result.images)
        footnote_issue = next((i for i in result.issues if i.feature == "footnotes"), None)
        total_footnotes_seen += footnote_issue.count if footnote_issue else 0

    assert total_footnotes_seen == total_footnotes_expected
    assert total_images_seen == total_images_expected
