"""Whether a save holds nothing but suggestions (#63).

Someone with the `suggest` role may change a document only by suggesting:
every difference between what is stored and what they send must be a
suggestion mark of their own. The test is to take their suggestions back out
of both versions — their insertions removed, their deletions un-struck, their
formatting reverted — and compare what is left. If the two agree, nothing was
changed directly.

Pure: no database, no HTTP. The editor enforces the same rule as you type
(lib/editor/suggestions.ts); this is the half that cannot be bypassed.
"""

from __future__ import annotations

import json
from typing import Any

INSERT = "suggestionInsert"
DELETE = "suggestionDelete"
FORMAT = "suggestionFormat"


def _marks(node: dict[str, Any]) -> list[dict[str, Any]]:
    marks = node.get("marks")
    return [m for m in marks if isinstance(m, dict)] if isinstance(marks, list) else []


def _key(mark: dict[str, Any]) -> str:
    attrs = mark.get("attrs") if isinstance(mark.get("attrs"), dict) else {}
    return json.dumps({"type": mark.get("type"), "attrs": attrs or {}}, sort_keys=True)


def _mine(mark: dict[str, Any], user_id: str) -> bool:
    attrs = mark.get("attrs")
    return isinstance(attrs, dict) and attrs.get("authorId") == user_id


def _without_mine(nodes: list[Any], user_id: str) -> list[Any]:
    out: list[Any] = []
    for node in nodes:
        if not isinstance(node, dict):
            continue
        marks = _marks(node)
        # Their proposed insertion: not part of the document yet.
        if any(m.get("type") == INSERT and _mine(m, user_id) for m in marks):
            continue
        kept: list[dict[str, Any]] = []
        for m in marks:
            kind = m.get("type")
            if kind == DELETE and _mine(m, user_id):
                continue  # their proposed deletion: the text stays
            if kind == FORMAT and _mine(m, user_id):
                continue  # handled below: the formatting reverted
            kept.append(m)
        for m in marks:
            if m.get("type") == FORMAT and _mine(m, user_id):
                attrs = m.get("attrs") or {}
                added = {_key(r) for r in attrs.get("added") or [] if isinstance(r, dict)}
                kept = [k for k in kept if _key(k) not in added]
                for r in attrs.get("removed") or []:
                    if isinstance(r, dict) and _key(r) not in {_key(k) for k in kept}:
                        kept.append({"type": r.get("type"), "attrs": r.get("attrs") or {}})
        copy = {k: v for k, v in node.items() if k not in ("marks", "content")}
        if kept:
            copy["marks"] = kept
        content = node.get("content")
        if isinstance(content, list):
            copy["content"] = _without_mine(content, user_id)
        out.append(copy)
    return out


def _canonical(node: Any) -> Any:
    """The same document however its text happens to be split into nodes."""
    if not isinstance(node, dict):
        return node
    out: dict[str, Any] = {"type": node.get("type")}
    attrs = node.get("attrs")
    if isinstance(attrs, dict):
        clean = {k: v for k, v in attrs.items() if v is not None}
        if clean:
            out["attrs"] = clean
    if node.get("type") == "text":
        out["text"] = node.get("text", "")
    marks = _marks(node)
    if marks:
        out["marks"] = sorted(_key(m) for m in marks)
    content = node.get("content")
    if isinstance(content, list):
        merged: list[dict[str, Any]] = []
        for child in (_canonical(c) for c in content):
            if not isinstance(child, dict):
                continue
            if child.get("type") == "text" and not child.get("text"):
                continue
            last = merged[-1] if merged else None
            if (
                last is not None
                and last.get("type") == "text"
                and child.get("type") == "text"
                and last.get("marks") == child.get("marks")
            ):
                last["text"] += child["text"]
            else:
                merged.append(child)
        out["content"] = merged
    return out


def only_suggestions(before: dict[str, Any], after: dict[str, Any], user_id: str) -> bool:
    """True when `after` differs from `before` only by `user_id`'s suggestions."""
    b = {**before, "content": _without_mine(before.get("content") or [], user_id)}
    a = {**after, "content": _without_mine(after.get("content") or [], user_id)}
    return _canonical(b) == _canonical(a)
