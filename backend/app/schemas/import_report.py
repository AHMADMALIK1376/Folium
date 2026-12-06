"""The fidelity report a .docx import produces (#67).

Importing never fails silently: whatever couldn't be carried over -- a
feature the editor doesn't have yet, a custom style with no match, more
images than a document may hold -- is folded into the nearest thing the
editor supports and named here instead of being dropped without a trace.

One `ImportIssueOut` per *kind* of thing that happened, not one per
occurrence: three footnotes in one document are one row with `count: 3`, so
the report reads as "here is what to check", not a wall of near-duplicates.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class ImportIssueOut(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # A short, stable key ("footnotes", "custom_style", ...) -- not shown to
    # the person, but stable across imports so a future "don't show me this
    # one again" or an analytics count has something to key on.
    feature: str = Field(min_length=1, max_length=60)
    # What the report shows as the row's heading ("Footnotes").
    label: str = Field(min_length=1, max_length=80)
    count: int = Field(ge=1, le=100000)
    # One sentence: what happened and why, in the reader's words, not the
    # importer's. "Not supported yet -- kept as ...", never "footnoteReference
    # element dropped".
    detail: str = Field(min_length=1, max_length=400)


class ImportReportOut(BaseModel):
    """Absent (not merely empty) on a document that came in with nothing to
    report -- the editor's banner shows nothing at all in that case, and the
    distinction between "nothing happened" and "an empty list of things that
    happened" is the whole mechanism for that silence."""

    model_config = ConfigDict(extra="forbid")

    source_filename: str = Field(min_length=1, max_length=500)
    issues: list[ImportIssueOut] = Field(default_factory=list, max_length=200)
