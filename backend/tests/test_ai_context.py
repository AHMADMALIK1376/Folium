"""services/ai/context.py (#71): the context selector. Fixed documents, by
the issue's own words ("Fixed-document tests that assert what text is
sent") -- every test below works from one TipTap document whose shape is
spelled out here, not generated, so a failure points at exactly which block
went missing or which cap misfired.

`_positions` is an independently written oracle, not a call into
app.services.ai.context: it exists so a bug shared between the oracle and
the code under test is a coincidence, not a tautology.
"""

import pytest

from app.services.ai.context import (
    Caps,
    SelectionTooLongError,
    outline,
    selection_context,
    whole_document_context,
)


def _text(s: str) -> dict:
    return {"type": "text", "text": s}


def _heading(level: int, text: str) -> dict:
    return {"type": "heading", "attrs": {"level": level}, "content": [_text(text)]}


def _para(text: str) -> dict:
    return {"type": "paragraph", "content": [_text(text)]}


# Title(1) / Intro(2) / Section One(3) / First(4) / Second(5) / Third(6) /
# Section Two(7) / Final(8) -- indices used below refer to this order.
BLOCKS = [
    _heading(1, "Title"),
    _para("Intro paragraph."),
    _heading(2, "Section One"),
    _para("First body paragraph."),
    _para("Second body paragraph."),
    _para("Third body paragraph."),
    _heading(2, "Section Two"),
    _para("Final paragraph."),
]
FIXED_DOC = {"type": "doc", "content": BLOCKS}


def _node_size(node: dict) -> int:
    """An independent reimplementation of ProseMirror's own position
    counting: a leaf's size is its text length; anything else is 2 (an open
    and a close token) plus its children's sizes."""
    if node.get("type") == "text":
        return len(node.get("text", ""))
    return 2 + sum(_node_size(c) for c in node.get("content") or [])


def _positions(blocks: list[dict]) -> list[tuple[int, int]]:
    """[(start, end), ...] for each top-level block, in document order."""
    out, pos = [], 0
    for node in blocks:
        size = _node_size(node)
        out.append((pos, pos + size))
        pos += size
    return out


POS = _positions(BLOCKS)  # POS[i] is BLOCKS[i]'s (start, end)


def test_the_oracle_and_fixture_agree_on_a_hand_checked_position():
    # "Title" is a level-1 heading: open token, then 5 characters of text,
    # then a close token -- 7 positions, starting at the document's own 0.
    assert POS[0] == (0, 7)


def test_selecting_entirely_inside_one_paragraph_returns_only_that_paragraph():
    start, end = POS[3]  # "First body paragraph."
    ctx = selection_context(FIXED_DOC, start, end)
    assert ctx.selection == "First body paragraph."


def test_a_cursor_with_nothing_selected_still_resolves_to_its_block():
    start, _end = POS[4]  # a bare cursor at the start of "Second body paragraph."
    ctx = selection_context(FIXED_DOC, start, start)
    assert ctx.selection == "Second body paragraph."


def test_a_selection_spanning_two_blocks_returns_both_in_order():
    start = POS[3][0]
    end = POS[4][1]
    ctx = selection_context(FIXED_DOC, start, end)
    assert ctx.selection == "First body paragraph.\n\nSecond body paragraph."


def test_neighbours_are_the_blocks_immediately_around_the_selection():
    start, end = POS[4]  # "Second body paragraph." alone
    ctx = selection_context(FIXED_DOC, start, end, neighbours=1)
    assert ctx.neighbours == "First body paragraph.\n\nThird body paragraph."


def test_neighbours_do_not_include_the_selection_itself():
    start, end = POS[4]
    ctx = selection_context(FIXED_DOC, start, end, neighbours=1)
    assert "Second body paragraph." not in ctx.neighbours


def test_neighbours_stop_at_the_edge_of_the_document():
    start, end = POS[0]  # "Title", the very first block: nothing comes before it
    ctx = selection_context(FIXED_DOC, start, end, neighbours=2)
    # Only what follows -- "Intro paragraph." and (capped to 2) "Section One"
    assert ctx.neighbours.startswith("Intro paragraph.")
    assert "Title" not in ctx.neighbours


def test_outline_is_every_heading_in_document_order():
    assert outline(FIXED_DOC) == ["Title", "Section One", "Section Two"]


def test_outline_is_present_in_a_selection_contexts_own_result():
    start, end = POS[3]
    ctx = selection_context(FIXED_DOC, start, end)
    assert ctx.outline == ["Title", "Section One", "Section Two"]


def test_a_selection_past_the_end_of_the_document_is_rejected():
    """The schema already rejects a reversed or negative range (#70); this
    is the service layer's own check, once it has a real document to check
    the range against."""
    end_of_doc = POS[-1][1]
    with pytest.raises(ValueError):
        selection_context(FIXED_DOC, end_of_doc, end_of_doc + 1000)


def test_an_oversized_selection_is_rejected_rather_than_silently_cut():
    """A selection the caller explicitly made is never trimmed without
    telling them -- that would rewrite only part of what they chose. The
    caller (rewrite.py) turns this into the wire contract's own `too_long`."""
    start, end = POS[3]
    tiny = Caps(selection_chars=5)
    with pytest.raises(SelectionTooLongError):
        selection_context(FIXED_DOC, start, end, caps=tiny)


def test_neighbours_are_capped_rather_than_growing_without_bound():
    start, end = POS[4]
    tiny = Caps(neighbour_chars=10)
    ctx = selection_context(FIXED_DOC, start, end, neighbours=1, caps=tiny)
    assert len(ctx.neighbours) <= 10


def test_outline_is_capped_rather_than_growing_without_bound():
    tiny = Caps(outline_chars=10)
    result = outline(FIXED_DOC, caps=tiny)
    assert sum(len(h) for h in result) <= 10
    assert result == ["Title"]  # the first heading alone already fits; the second would not


def test_whole_document_context_is_capped():
    """The scenario named in the issue: a long document's automatically
    gathered context stays within the cap, whatever the document's own
    length -- 200 pages of a real document is simulated here as plain text
    already far past any sane per-request size."""
    two_hundred_pages = "Page content. " * 20_000  # ~280,000 characters
    tiny = Caps(whole_document_chars=1000)
    result = whole_document_context(two_hundred_pages, caps=tiny)
    assert len(result) <= 1000


def test_whole_document_context_is_not_truncated_when_it_already_fits():
    result = whole_document_context("Short document.", caps=Caps(whole_document_chars=1000))
    assert result == "Short document."
