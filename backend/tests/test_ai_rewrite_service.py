"""services/ai/rewrite.py, exercised directly against the real test database
but with Claude itself replaced -- exactly as collab.py's own suite replaces
y-sweet's SDK call and asserts everything around it.
"""

import json
import uuid
from dataclasses import dataclass, field

import pytest
from pydantic import SecretStr
from sqlalchemy import select

from app.config import settings
from app.db.session import AsyncSessionLocal
from app.models import AiRequest, Document, User
from app.schemas.ai import RewriteRequest
from app.services.ai import pipeline as pipeline_module
from app.services.ai import rewrite as rewrite_module


@dataclass
class FakeUsage:
    input_tokens: int
    output_tokens: int


@dataclass
class FakeMessage:
    usage: FakeUsage


@dataclass
class FakeStream:
    """Stands in for the Anthropic SDK's own `MessageStream`: an async
    iterable of text deltas, then a final message carrying usage."""

    deltas: list[str]
    message: FakeMessage

    async def _iter(self):
        for chunk in self.deltas:
            yield chunk

    @property
    def text_stream(self):
        return self._iter()

    async def get_final_message(self) -> FakeMessage:
        return self.message


@dataclass
class FakeOpenStream:
    """Stands in for `open_stream`'s own async context manager."""

    stream: FakeStream
    calls: list[tuple[str, str]] = field(default_factory=list)

    def __call__(self, *, system: str, user_text: str):
        self.calls.append((system, user_text))
        return self

    async def __aenter__(self):
        return self.stream

    async def __aexit__(self, *exc_info):
        return False


class FakeFailingOpenStream:
    def __call__(self, *, system: str, user_text: str):
        return self

    async def __aenter__(self):
        raise RuntimeError("upstream exploded")

    async def __aexit__(self, *exc_info):
        return False


@pytest.fixture(autouse=True)
def ai_configured(monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", SecretStr("sk-ant-test"))
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "ai_daily_limit", 20)


def _doc_content(text: str) -> dict:
    return {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}]}


async def _make_user_and_doc(text: str = "Some document text.") -> tuple[User, Document]:
    async with AsyncSessionLocal() as session:
        user = User(email=f"{uuid.uuid4()}@example.com", display_name="Rewriter")
        session.add(user)
        await session.flush()
        doc = Document(owner_id=user.id, title="Doc", content=_doc_content(text), content_text=text)
        session.add(doc)
        await session.commit()
        await session.refresh(user)
        await session.refresh(doc)
        return user, doc


def _events(raw: bytes | list[bytes]) -> list[tuple[str, dict]]:
    """Parse the `event: x\\ndata: y\\n\\n` frames this service yields."""
    chunks = raw if isinstance(raw, list) else [raw]
    out = []
    for chunk in chunks:
        text = chunk.decode()
        lines = [line for line in text.strip("\n").split("\n") if line]
        name = lines[0].removeprefix("event: ")
        data = json.loads(lines[1].removeprefix("data: "))
        out.append((name, data))
    return out


def test_ai_requests_has_no_column_that_could_hold_content():
    """The rule the issue states outright: "API key only on the server; no
    content in logs." Pinned at the schema level so a future column addition
    has to clear this test, not just a reviewer's attention."""
    columns = {c.name for c in AiRequest.__table__.columns}
    assert columns == {
        "id",
        "user_id",
        "document_id",
        "feature",
        "instruction",
        "input_tokens",
        "output_tokens",
        "outcome",
        "created_at",
    }


async def test_streams_deltas_then_done(monkeypatch):
    user, doc = await _make_user_and_doc()
    fake = FakeOpenStream(FakeStream(["Hello", " there."], FakeMessage(FakeUsage(10, 4))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 5}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    events = _events(frames)
    assert events[0] == ("delta", {"text": "Hello"})
    assert events[1] == ("delta", {"text": " there."})
    name, data = events[2]
    assert name == "done"
    assert data["usage"] == {"input": 10, "output": 4}
    assert data["remaining_today"] == 19
    assert uuid.UUID(data["request_id"])

    # Logged, with the right shape, and nothing that was said to Claude.
    async with AsyncSessionLocal() as session:
        row = (await session.execute(select(AiRequest).where(AiRequest.user_id == user.id))).scalar_one()
    assert row.feature == "rewrite"
    assert row.instruction == "shorter"
    assert row.input_tokens == 10
    assert row.output_tokens == 4
    assert row.outcome is None
    assert row.document_id == doc.id


async def test_the_kill_switch_short_circuits_before_any_call(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)
    user, doc = await _make_user_and_doc()
    called = False

    def fail_if_called(**kwargs):
        nonlocal called
        called = True

    monkeypatch.setattr(pipeline_module, "open_stream", fail_if_called)

    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 5}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    assert called is False
    assert _events(frames) == [("error", {"code": "ai_disabled"})]

    async with AsyncSessionLocal() as session:
        count = len((await session.execute(select(AiRequest).where(AiRequest.user_id == user.id)))
                     .scalars().all())
    assert count == 0


async def test_a_blank_key_is_the_same_as_the_switch_being_off(monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", SecretStr("   "))
    user, doc = await _make_user_and_doc()
    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 5}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]
    assert _events(frames) == [("error", {"code": "ai_disabled"})]


async def test_limit_reached_stops_before_logging_a_new_attempt(monkeypatch):
    monkeypatch.setattr(settings, "ai_daily_limit", 1)
    user, doc = await _make_user_and_doc()

    async with AsyncSessionLocal() as session:
        session.add(AiRequest(user_id=user.id, document_id=doc.id, feature="rewrite", instruction="shorter"))
        await session.commit()

    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 5}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    events = _events(frames)
    assert events[0][0] == "error"
    assert events[0][1]["code"] == "limit_reached"
    assert "resets_at" in events[0][1]

    async with AsyncSessionLocal() as session:
        count = len((await session.execute(select(AiRequest).where(AiRequest.user_id == user.id)))
                     .scalars().all())
    assert count == 1  # only the one seeded above -- this attempt was never logged


async def test_an_upstream_failure_still_counts_the_attempt_and_reports_cleanly(monkeypatch):
    user, doc = await _make_user_and_doc()
    monkeypatch.setattr(pipeline_module, "open_stream", FakeFailingOpenStream())

    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 5}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    assert _events(frames) == [("error", {"code": "upstream_error"})]

    async with AsyncSessionLocal() as session:
        row = (await session.execute(select(AiRequest).where(AiRequest.user_id == user.id))).scalar_one()
    assert row.outcome == "error"
    assert row.input_tokens is None


async def test_a_tone_instruction_is_woven_into_the_system_prompt(monkeypatch):
    user, doc = await _make_user_and_doc()
    fake = FakeOpenStream(FakeStream(["ok"], FakeMessage(FakeUsage(1, 1))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = RewriteRequest.model_validate(
        {"selection": {"from": 0, "to": 5}, "instruction": "tone", "tone": "formal"}
    )
    async with AsyncSessionLocal() as session:
        [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    system, user_text = fake.calls[0]
    assert "formal" in system
    # A single-paragraph document: no heading to put in an outline, no other
    # block to be a neighbour -- just the passage itself, labelled.
    assert user_text == "Passage to rewrite:\nSome document text."


async def test_a_custom_instructions_own_wording_reaches_the_system_prompt(monkeypatch):
    user, doc = await _make_user_and_doc()
    fake = FakeOpenStream(FakeStream(["ok"], FakeMessage(FakeUsage(1, 1))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = RewriteRequest.model_validate(
        {
            "selection": {"from": 0, "to": 5},
            "instruction": "custom",
            "detail": "make it sound like a press release",
        }
    )
    async with AsyncSessionLocal() as session:
        [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]

    system, _user_text = fake.calls[0]
    assert "make it sound like a press release" in system


async def test_a_selection_past_the_end_of_the_document_is_reported_as_too_long():
    """The schema accepts any non-decreasing, non-negative range -- it has
    no document to check against. Once this reaches a real one, a range
    past its end (most likely a stale selection: the document changed
    underneath it) is reported the same way an oversized one is."""
    user, doc = await _make_user_and_doc("Short.")
    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 100_000}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]
    assert _events(frames) == [("error", {"code": "too_long"})]


async def test_an_oversized_selection_is_reported_as_too_long_without_logging_an_attempt():
    user, doc = await _make_user_and_doc("word " * 2000)
    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 9000}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]
    assert _events(frames) == [("error", {"code": "too_long"})]

    async with AsyncSessionLocal() as session:
        count = len((await session.execute(select(AiRequest).where(AiRequest.user_id == user.id)))
                     .scalars().all())
    assert count == 0


async def test_the_kill_switch_is_checked_before_the_selection_is_even_read(monkeypatch):
    """Cheap, document-free work first: a disabled deployment never pays for
    walking the document just to find out it won't be used."""
    monkeypatch.setattr(settings, "ai_enabled", False)
    user, doc = await _make_user_and_doc("Short.")
    # A selection that would otherwise be rejected as too_long, to prove the
    # kill switch -- not the selection check -- is what answered.
    req = RewriteRequest.model_validate({"selection": {"from": 0, "to": 100_000}, "instruction": "shorter"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in rewrite_module.stream_rewrite(session, document=doc, user=user, request=req)]
    assert _events(frames) == [("error", {"code": "ai_disabled"})]
