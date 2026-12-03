"""A person's preferences, as the API reads and writes them.

Autoformat names rules by id (the editor's registry, frontend
lib/editor/autoformat.ts). The ids are bounded, not enumerated: a rule the
editor gains later must not need a backend change to be switched off, and an
id the editor does not know is simply never consulted.
"""

from __future__ import annotations

import re

from pydantic import BaseModel, ConfigDict, Field, field_validator

RULE_ID = re.compile(r"^[A-Za-z][A-Za-z0-9]{0,39}$")
MAX_RULES = 50


def _rule_ids(v: list[str]) -> list[str]:
    for rule in v:
        if not RULE_ID.match(rule):
            raise ValueError(f"{rule!r} is not a rule id")
    return list(dict.fromkeys(v))  # once each, in the order given


class Autoformat(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # The rules switched off. Everything else is on.
    off: list[str] = Field(default_factory=list, max_length=MAX_RULES)
    # The rules that have already shown their first-time toast.
    announced: list[str] = Field(default_factory=list, max_length=MAX_RULES)

    _off = field_validator("off")(_rule_ids)
    _announced = field_validator("announced")(_rule_ids)


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")

    autoformat: Autoformat = Field(default_factory=Autoformat)
