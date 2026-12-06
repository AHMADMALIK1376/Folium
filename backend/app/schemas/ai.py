from typing import Literal

from pydantic import BaseModel, Field, model_validator

# Frontend Specification §3.1's own wire contract.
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
    # Free text for instruction == "custom" -- what the person actually typed
    # (e.g. "make this sound more like a press release"). #71's own prompt
    # preset for "custom" folds this into the system prompt; without it,
    # "custom" had nothing to be custom about.
    detail: str | None = None

    @model_validator(mode="after")
    def _tone_matches_instruction(self) -> "RewriteRequest":
        if self.tone is not None and self.instruction != "tone":
            raise ValueError("tone is only meaningful with instruction 'tone'")
        if self.detail is not None and self.instruction != "custom":
            raise ValueError("detail is only meaningful with instruction 'custom'")
        return self


class AskRequest(BaseModel):
    """One call to the Ask Folium surface (#71's backend; #73 is its own
    panel). `mode` picks which of #71's two remaining prompt presets to use;
    `question` is required for `ask` and meaningless for `summarise`, which
    always summarises the whole document.
    """

    mode: Literal["ask", "summarise"] = "ask"
    question: str | None = None

    @model_validator(mode="after")
    def _question_matches_mode(self) -> "AskRequest":
        if self.mode == "ask" and not (self.question and self.question.strip()):
            raise ValueError("question is required for mode 'ask'")
        if self.mode == "summarise" and self.question is not None:
            raise ValueError("summarise takes no question -- it always summarises the whole document")
        return self
