import pytest
from pydantic import ValidationError

from app.schemas.ai import RewriteRequest


def test_accepts_a_well_formed_selection():
    req = RewriteRequest.model_validate({"selection": {"from": 10, "to": 40}, "instruction": "shorter"})
    assert req.selection.from_ == 10
    assert req.selection.to == 40
    assert req.tone is None


def test_rejects_a_reversed_range():
    with pytest.raises(ValidationError):
        RewriteRequest.model_validate({"selection": {"from": 40, "to": 10}, "instruction": "shorter"})


def test_rejects_a_negative_position():
    with pytest.raises(ValidationError):
        RewriteRequest.model_validate({"selection": {"from": -1, "to": 10}, "instruction": "shorter"})


def test_an_empty_selection_is_well_formed():
    """from == to: a cursor with nothing selected. The service layer, not the
    schema, decides whether an empty selection is usable for a given
    instruction."""
    req = RewriteRequest.model_validate({"selection": {"from": 10, "to": 10}, "instruction": "shorter"})
    assert req.selection.from_ == req.selection.to == 10


def test_rejects_an_unknown_instruction():
    with pytest.raises(ValidationError):
        RewriteRequest.model_validate({"selection": {"from": 0, "to": 10}, "instruction": "rephrase"})


def test_tone_is_accepted_with_the_tone_instruction():
    req = RewriteRequest.model_validate(
        {"selection": {"from": 0, "to": 10}, "instruction": "tone", "tone": "formal"}
    )
    assert req.tone == "formal"


def test_tone_is_rejected_with_any_other_instruction():
    """Otherwise a client could send a tone the UI never offered for that
    preset, and the prompt built from it would be the client's choice, not
    the preset's."""
    with pytest.raises(ValidationError):
        RewriteRequest.model_validate(
            {"selection": {"from": 0, "to": 10}, "instruction": "shorter", "tone": "formal"}
        )
