"""How a document sits on paper.

Stored as one JSONB column, validated here. The column is jsonb because page
size, orientation and the four margins are a single setting that nothing
queries or sorts on — but jsonb enforces nothing, so this module is the only
thing standing between a typo and a document that renders at 400 inches wide.
Every field is bounded.

Inches, not millimetres. Word's presets are stated in inches and this exists to
match them; 0.75in is exact where 19.05mm is a rounding artefact of it. CSS
understands `in` natively, so the number stored is the number rendered.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_serializer

PageSize = Literal["a4", "letter", "legal"]
Orientation = Literal["portrait", "landscape"]

# The widest sensible margin is bounded by the narrowest page. Letter and Legal
# are 8.5in across, so 4in a side would leave nothing to write on; 3 leaves half
# an inch, which is absurd but not degenerate, and refusing it is not this
# module's job. Zero is allowed: a full-bleed document is a real thing.
MIN_MARGIN_IN = 0.0
MAX_MARGIN_IN = 3.0


class PageMargins(BaseModel):
    model_config = ConfigDict(extra="forbid")

    top: float = Field(default=1.0, ge=MIN_MARGIN_IN, le=MAX_MARGIN_IN)
    right: float = Field(default=1.0, ge=MIN_MARGIN_IN, le=MAX_MARGIN_IN)
    bottom: float = Field(default=1.0, ge=MIN_MARGIN_IN, le=MAX_MARGIN_IN)
    left: float = Field(default=1.0, ge=MIN_MARGIN_IN, le=MAX_MARGIN_IN)


class PageSetup(BaseModel):
    """The whole setting, with defaults that match Word's Normal on A4.

    `extra="forbid"` throughout. A misspelled key in a jsonb column is
    invisible: it saves, it round-trips, and the setting it was meant to change
    simply never applies. Rejecting it at the door is the only place that can
    be noticed.
    """

    model_config = ConfigDict(extra="forbid")

    size: PageSize = "a4"
    orientation: Orientation = "portrait"
    margins: PageMargins = Field(default_factory=PageMargins)
    # None until someone adds a header or footer, and then left out rather
    # than sent as null, so a page setup reads the same as it did before
    # headers existed.
    header_footer: HeaderFooter | None = None

    @model_serializer(mode="wrap")
    def _drop_unset_header_footer(self, handler):  # type: ignore[no-untyped-def]
        data = handler(self)
        if data.get("header_footer") is None:
            data.pop("header_footer", None)
        return data


# --- Headers and footers ---------------------------------------------------
#
# Stored with the page setup because they are part of how the document sits on
# paper, change as rarely, and save through the same autosave. Their content is
# a tiny inline language rather than full TipTap JSON: text with bold or italic,
# and two fields — the page's number and the number of pages — which the editor
# fills in per page. Everything is bounded, for the reason above.

MAX_SLOT_ITEMS = 50
MAX_TEXT = 500


class InlineMark(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["bold", "italic"]


class InlineText(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["text"]
    text: str = Field(min_length=1, max_length=MAX_TEXT)
    marks: list[InlineMark] | None = Field(default=None, max_length=2)

    @model_serializer(mode="wrap")
    def _drop_no_marks(self, handler):  # type: ignore[no-untyped-def]
        data = handler(self)
        if data.get("marks") is None:
            data.pop("marks", None)
        return data


class PageField(BaseModel):
    """The number of the page it is printed on, or of pages in all."""

    model_config = ConfigDict(extra="forbid")

    type: Literal["pageNumber", "pageCount"]


Inline = Annotated[InlineText | PageField, Field(discriminator="type")]


class Slots(BaseModel):
    """A header or footer: what sits at the left, the centre and the right."""

    model_config = ConfigDict(extra="forbid")

    left: list[Inline] = Field(default_factory=list, max_length=MAX_SLOT_ITEMS)
    center: list[Inline] = Field(default_factory=list, max_length=MAX_SLOT_ITEMS)
    right: list[Inline] = Field(default_factory=list, max_length=MAX_SLOT_ITEMS)


class PageNumbering(BaseModel):
    model_config = ConfigDict(extra="forbid")

    format: Literal["decimal", "lower-roman", "upper-alpha"] = "decimal"
    start: int = Field(default=1, ge=1, le=9999)


class HeaderFooter(BaseModel):
    """One header and footer for the whole document, with Word's two options:
    a different first page (a cover with none, usually) and different odd and
    even pages (numbers on the outside edge of facing pages). `header` and
    `footer` are the odd pages' when odd and even differ."""

    model_config = ConfigDict(extra="forbid")

    different_first: bool = False
    different_odd_even: bool = False
    numbering: PageNumbering = Field(default_factory=PageNumbering)
    header: Slots = Field(default_factory=Slots)
    footer: Slots = Field(default_factory=Slots)
    first_header: Slots = Field(default_factory=Slots)
    first_footer: Slots = Field(default_factory=Slots)
    even_header: Slots = Field(default_factory=Slots)
    even_footer: Slots = Field(default_factory=Slots)


PageSetup.model_rebuild()
