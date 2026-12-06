"""The context selector (#71): what text actually reaches Claude, chosen
from the *stored* document -- the selection's own `from`/`to` are ProseMirror
positions, read against `document.content`, never trusted as a string the
client supplies -- and capped, so one long document cannot turn one request
into an unbounded one.

Position counting matches ProseMirror's own: a text node's size is its text
length; any other node costs 2 (an opening and a closing token) plus its
children's sizes. Block-level granularity is deliberate, not a shortcut taken
for lack of time -- slicing *inside* a paragraph by character position would
need the same per-mark, per-inline-node walk pagination.ts already does on
the frontend, for precision this issue's own scenarios never ask for: every
rewrite, ask and summary in this product's surface operates on whole blocks.
"""

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class Caps:
    """Default limits, generous enough for ordinary use and small enough
    that nothing here can turn into an unbounded request. All four are
    independent -- hitting one never borrows room from another."""

    selection_chars: int = 4000
    neighbour_chars: int = 2000
    outline_chars: int = 1000
    whole_document_chars: int = 12000


DEFAULT_CAPS = Caps()


class SelectionTooLongError(Exception):
    """The caller's own selection, alone, exceeds what one request may send.

    Never silently truncated: cutting a passage someone explicitly chose
    would rewrite only part of it without telling them. The caller turns
    this into the wire contract's own `too_long` error.
    """


@dataclass(frozen=True)
class SelectionContext:
    selection: str
    neighbours: str
    outline: list[str] = field(default_factory=list)


def _node_size(node: dict[str, Any]) -> int:
    if node.get("type") == "text":
        return len(node.get("text", ""))
    content = node.get("content")
    children = content if isinstance(content, list) else []
    return 2 + sum(_node_size(child) for child in children if isinstance(child, dict))


def _block_positions(doc: dict[str, Any]) -> list[tuple[int, int, dict[str, Any]]]:
    """[(start, end, node), ...] for each top-level block, in document order."""
    content = doc.get("content")
    blocks: list[tuple[int, int, dict[str, Any]]] = []
    pos = 0
    for node in content if isinstance(content, list) else []:
        if not isinstance(node, dict):
            continue
        size = _node_size(node)
        blocks.append((pos, pos + size, node))
        pos += size
    return blocks


def _block_text(node: dict[str, Any]) -> str:
    """Plain text of one block, text nodes only -- matches doc_to_plain_text's
    own walk, kept local rather than shared so this module never depends on
    import/export's own code changing shape for unrelated reasons."""

    def walk(n: dict[str, Any]) -> str:
        if not isinstance(n, dict):
            return ""
        if n.get("type") == "text":
            return n.get("text", "")
        content = n.get("content")
        if not isinstance(content, list):
            return ""
        return "".join(walk(child) for child in content)

    return walk(node).strip()


def _join_capped(texts: list[str], cap: int) -> list[str]:
    """As many whole items from `texts`, in order, as fit within `cap`
    combined characters. An item that would push the running total over the
    cap is left out entirely, along with everything after it -- no item is
    itself ever partially included."""
    kept: list[str] = []
    total = 0
    for text in texts:
        if total + len(text) > cap:
            break
        kept.append(text)
        total += len(text)
    return kept


def outline(doc: dict[str, Any], *, caps: Caps = DEFAULT_CAPS) -> list[str]:
    """Every heading's text, in document order, capped in total length."""
    headings = [_block_text(node) for _s, _e, node in _block_positions(doc) if node.get("type") == "heading"]
    return _join_capped(headings, caps.outline_chars)


def selection_context(
    doc: dict[str, Any],
    from_: int,
    to: int,
    *,
    neighbours: int = 2,
    caps: Caps = DEFAULT_CAPS,
) -> SelectionContext:
    """The text a rewrite (or any selection-scoped feature) should see: the
    selected passage itself, the blocks immediately around it for context,
    and the document's outline.

    Raises SelectionTooLongError if the selection alone is over cap; raises
    ValueError for a range outside the document, the same failure mode an
    out-of-range request would hit without this check, just surfaced before
    any text is touched.
    """
    blocks = _block_positions(doc)
    doc_end = blocks[-1][1] if blocks else 0
    if from_ > doc_end or to > doc_end:
        raise ValueError(f"selection [{from_}, {to}) is outside the document (length {doc_end})")

    overlapping = [i for i, (start, end, _node) in enumerate(blocks) if end > from_ and start < to]
    if not overlapping:
        # from_ == to: a bare cursor, not a range. Half-open containment
        # (start <= pos < end) so a position sitting exactly on the boundary
        # between two blocks resolves to the one it is the *start* of --
        # where typing would actually land -- not the one it ends. The one
        # position with nothing after it (end of document) falls through to
        # the last block instead.
        overlapping = [i for i, (start, end, _node) in enumerate(blocks) if start <= from_ < end]
        if not overlapping and blocks and from_ == blocks[-1][1]:
            overlapping = [len(blocks) - 1]

    if not overlapping:
        selected_text = ""
        first = last = None
    else:
        first, last = overlapping[0], overlapping[-1]
        selected_text = "\n\n".join(_block_text(blocks[i][2]) for i in range(first, last + 1))

    if len(selected_text) > caps.selection_chars:
        raise SelectionTooLongError(
            f"selection is {len(selected_text)} characters, over the {caps.selection_chars} cap"
        )

    neighbour_nodes: list[dict[str, Any]] = []
    if first is not None:
        before = blocks[max(0, first - neighbours) : first]
        after = blocks[last + 1 : last + 1 + neighbours]
        neighbour_nodes = [node for _s, _e, node in before] + [node for _s, _e, node in after]
    neighbour_texts = _join_capped([_block_text(n) for n in neighbour_nodes], caps.neighbour_chars)

    return SelectionContext(
        selection=selected_text,
        neighbours="\n\n".join(neighbour_texts),
        outline=outline(doc, caps=caps),
    )


def whole_document_context(text: str, *, caps: Caps = DEFAULT_CAPS) -> str:
    """A document's full plain text (already maintained on `content_text`),
    capped from the start -- simple and deterministic. Good enough for a
    summary or an answer grounded in "most of a very long document"; a
    smarter strategy (the outline plus a sample of sections) can replace
    this later without changing the contract callers rely on.
    """
    return text[: caps.whole_document_chars]
