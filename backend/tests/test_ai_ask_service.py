"""services/ai/ask.py (#71): the same pipeline rewrite.py uses, with a
different context (the whole document, capped) and a different pair of
prompt presets (ask, summarise)."""

import json
import uuid
from dataclasses import dataclass, field

import pytest
from pydantic import SecretStr
from sqlalchemy import select

from app.config import settings
from app.db.session import AsyncSessionLocal
from app.models import AiRequest, Document, User
from app.schemas.ai import AskRequest
from app.services.ai import ask as ask_module
from app.services.ai import pipeline as pipeline_module


@dataclass
class FakeUsage:
    input_tokens: int
    output_tokens: int


@dataclass
class FakeMessage:
    usage: FakeUsage


@dataclass
class FakeStream:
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
    stream: FakeStream
    calls: list[tuple[str, str]] = field(default_factory=list)

    def __call__(self, *, system: str, user_text: str):
        self.calls.append((system, user_text))
        return self

    async def __aenter__(self):
        return self.stream

    async def __aexit__(self, *exc_info):
        return False


@pytest.fixture(autouse=True)
def ai_configured(monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", SecretStr("sk-ant-test"))
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "ai_daily_limit", 20)


async def _make_user_and_doc(content_text: str) -> tuple[User, Document]:
    async with AsyncSessionLocal() as session:
        user = User(email=f"{uuid.uuid4()}@example.com", display_name="Asker")
        session.add(user)
        await session.flush()
        doc = Document(owner_id=user.id, title="Doc", content_text=content_text)
        session.add(doc)
        await session.commit()
        await session.refresh(user)
        await session.refresh(doc)
        return user, doc


def _events(frames: list[bytes]) -> list[tuple[str, dict]]:
    out = []
    for frame in frames:
        lines = [line for line in frame.decode().strip("\n").split("\n") if line]
        out.append((lines[0].removeprefix("event: "), json.loads(lines[1].removeprefix("data: "))))
    return out


async def test_ask_sends_the_question_and_the_document(monkeypatch):
    user, doc = await _make_user_and_doc("The quarterly numbers are strong.")
    fake = FakeOpenStream(FakeStream(["They grew."], FakeMessage(FakeUsage(3, 2))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = AskRequest.model_validate({"mode": "ask", "question": "How did revenue do?"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in ask_module.stream_ask(session, document=doc, user=user, request=req)]

    assert _events(frames)[-1][0] == "done"
    system, user_text = fake.calls[0]
    assert "question" in system.lower()
    assert "How did revenue do?" in user_text
    assert "quarterly numbers are strong" in user_text


    async with AsyncSessionLocal() as session:
        row = (await session.execute(select(AiRequest).where(AiRequest.user_id == user.id))).scalar_one()
    assert row.feature == "ask"
    assert row.instruction is None


async def test_summarise_sends_no_question(monkeypatch):
    user, doc = await _make_user_and_doc("A document about quarterly numbers.")
    fake = FakeOpenStream(FakeStream(["A summary."], FakeMessage(FakeUsage(3, 2))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = AskRequest.model_validate({"mode": "summarise"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in ask_module.stream_ask(session, document=doc, user=user, request=req)]

    assert _events(frames)[-1][0] == "done"
    system, user_text = fake.calls[0]
    assert "summaris" in system.lower()
    assert user_text == "A document about quarterly numbers."


    async with AsyncSessionLocal() as session:
        row = (await session.execute(select(AiRequest).where(AiRequest.user_id == user.id))).scalar_one()
    assert row.feature == "summarise"


async def test_a_very_long_document_stays_within_the_whole_document_cap(monkeypatch):
    """The issue's own scenario: a 200-page document's summary -- gathered
    automatically, not something the user selected -- stays within cap
    rather than being rejected the way an oversized *selection* is."""
    two_hundred_pages = "Page content. " * 20_000
    user, doc = await _make_user_and_doc(two_hundred_pages)
    fake = FakeOpenStream(FakeStream(["A summary."], FakeMessage(FakeUsage(3, 2))))
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    req = AskRequest.model_validate({"mode": "summarise"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in ask_module.stream_ask(session, document=doc, user=user, request=req)]

    assert _events(frames)[-1][0] == "done"
    _system, user_text = fake.calls[0]
    from app.services.ai.context import DEFAULT_CAPS

    assert len(user_text) <= DEFAULT_CAPS.whole_document_chars


async def test_the_kill_switch_applies_to_ask_too(monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)
    user, doc = await _make_user_and_doc("Some text.")
    req = AskRequest.model_validate({"mode": "ask", "question": "What is this?"})
    async with AsyncSessionLocal() as session:
        frames = [b async for b in ask_module.stream_ask(session, document=doc, user=user, request=req)]
    assert _events(frames) == [("error", {"code": "ai_disabled"})]
