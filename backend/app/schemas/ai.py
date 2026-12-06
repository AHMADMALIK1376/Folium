from typing import Literal

from pydantic import BaseModel, Field, model_validator

# Frontend Specification §3.1's own wire contract. "custom" needs `tone` (or a
# future free-text field #71 adds) to mean anything; the rest are self-
# contained presets.
Instruction = Literal["shorter", "longer", "clearer", "fix_grammar", "tone", "custom"]


class Selection(BaseModel):
    """ProseMirror positions, not an offset into any string this API returns.

    The API reads the text at these positions from the *stored* document, not
    from whatever the client sends, exactly as the Frontend Specification
    requires -- a client cannot smuggle its own context into the prompt by
    lying about what a range contains.
    """

    from_: int = Field(alias="from")
    to: int

    model_config = {"populate_by_name": True}

    @model_validator(mode="after")
    def _ordered(self) -> "Selection":
        if self.from_ < 0 or self.to < self.from_:
            raise ValueError("selection must be a non-negative, non-decreasing range")
        return self


class RewriteRequest(BaseModel):
    selection: Selection
    instruction: Instruction
    tone: str | None = None

    @model_validator(mode="after")
    def _tone_matches_instruction(self) -> "RewriteRequest":
        if self.tone is not None and self.instruction != "tone":
            raise ValueError("tone is only meaningful with instruction 'tone'")
        return self
