"""A document's paragraph styles.

Stored as one jsonb column (documents.styles), validated here, because jsonb
enforces nothing. A style says how a kind of paragraph looks — font, size,
weight, colour, spacing — and every paragraph that uses it follows it, which is
the whole point: change Heading 2 once and every H2 changes.

Every field is optional ("not set: inherit") and bounded. Sizes and spacing are
in points, as Word states them; the editor renders points directly.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, RootModel, field_validator, model_serializer

MAX_STYLES = 50
STYLE_ID = re.compile(r"^[a-z0-9][a-z0-9-]{0,39}$")
# A CSS font-family list, plainly spelled: names, spaces, commas, quotes,
# hyphens. Nothing that could close the declaration it is written into.
FONT_FAMILY = re.compile(r"^[A-Za-z0-9 ,'\"-]{1,100}$")
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")


class StyleDef(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=60)
    based_on: str | None = Field(default=None, max_length=40)
    font_family: str | None = None
    font_size: float | None = Field(default=None, ge=6, le=96)
    font_weight: Literal[400, 500, 600, 700, 800] | None = None
    color: str | None = None
    italic: bool | None = None
    underline: bool | None = None
    space_before: float | None = Field(default=None, ge=0, le=96)
    space_after: float | None = Field(default=None, ge=0, le=96)
    line_height: float | None = Field(default=None, ge=0.8, le=3)
    keep_with_next: bool | None = None
    page_break_before: bool | None = None
    # Headings: drawn with their outline number, 1 / 1.1 / 1.1.1 (#60).
    numbered: bool | None = None

    @field_validator("font_family")
    @classmethod
    def _font(cls, v: str | None) -> str | None:
        if v is not None and not FONT_FAMILY.match(v):
            raise ValueError("font_family has characters a font name does not")
        return v

    @field_validator("color")
    @classmethod
    def _color(cls, v: str | None) -> str | None:
        if v is not None and not COLOR.match(v):
            raise ValueError("color must be #rrggbb")
        return v

    @model_serializer(mode="wrap")
    def _drop_unset(self, handler):  # type: ignore[no-untyped-def]
        return {k: v for k, v in handler(self).items() if v is not None}


class Styles(RootModel[dict[str, StyleDef]]):
    """The set, by id. Ids are what paragraphs refer to, so they are short,
    lowercase and stable; names are what people see and may be changed."""

    root: dict[str, StyleDef] = Field(max_length=MAX_STYLES)

    @field_validator("root")
    @classmethod
    def _ids(cls, v: dict[str, StyleDef]) -> dict[str, StyleDef]:
        for key, style in v.items():
            if not STYLE_ID.match(key):
                raise ValueError(f"style id {key!r} must be lowercase letters, digits and hyphens")
            if style.based_on is not None and style.based_on not in v:
                raise ValueError(f"style {key!r} is based on {style.based_on!r}, which is not in the set")
        return v
