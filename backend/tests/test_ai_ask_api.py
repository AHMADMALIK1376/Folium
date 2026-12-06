"""POST /documents/{id}/ai/ask over real HTTP (#71) -- the role-check
scenario the issue names ("View-only user asks; 200-page doc summary stays
within cap") lives here, at the layer that actually enforces permission.
"""

import json
import uuid
from dataclasses import dataclass

import pytest
from httpx import AsyncClient
from pydantic import SecretStr

from app.config import settings
from app.services.ai import pipeline as pipeline_module
from app.services.ai.context import DEFAULT_CAPS
from tests.conftest import auth_headers


@dataclass
class _FakeUsage:
    input_tokens: int
    output_tokens: int


@dataclass
class _FakeMessage:
    usage: _FakeUsage


@dataclass
class _FakeStream:
    deltas: list[str]

    async def _iter(self):
        for chunk in self.deltas:
            yield chunk

    @property
    def text_stream(self):
        return self._iter()

    async def get_final_message(self) -> _FakeMessage:
        return _FakeMessage(_FakeUsage(5, 2))


class _FakeOpenStream:
    def __init__(self):
        self.calls: list[tuple[str, str]] = []

    def __call__(self, *, system: str, user_text: str):
        self.calls.append((system, user_text))
        return self

    async def __aenter__(self):
        return _FakeStream(["An answer."])

    async def __aexit__(self, *exc_info):
        return False


@pytest.fixture
def alice_email() -> str:
    return f"alice-{uuid.uuid4()}@example.com"


@pytest.fixture
def bob_email() -> str:
    return f"bob-{uuid.uuid4()}@example.com"


@pytest.fixture(autouse=True)
def ai_configured(monkeypatch):
    monkeypatch.setattr(settings, "anthropic_api_key", SecretStr("sk-ant-test"))
    monkeypatch.setattr(settings, "ai_enabled", True)
    monkeypatch.setattr(settings, "ai_daily_limit", 20)


async def ensure_user(client: AsyncClient, email: str) -> None:
    await client.get("/api/v1/me", headers=auth_headers(email))


async def make_doc(client: AsyncClient, email: str, text: str = "Some text.") -> str:
    response = await client.post(
        "/api/v1/documents",
        json={
            "title": "Doc",
            "content": {
                "type": "doc",
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}],
            },
        },
        headers=auth_headers(email),
    )
    return response.json()["id"]


def parse_sse(body: str) -> list[tuple[str, dict]]:
    events = []
    for frame in body.strip("\n").split("\n\n"):
        if not frame:
            continue
        lines = frame.split("\n")
        events.append((lines[0].removeprefix("event: "), json.loads(lines[1].removeprefix("data: "))))
    return events


async def test_a_view_only_user_may_ask(client: AsyncClient, alice_email, bob_email, monkeypatch):
    """The scenario the issue names: a view-only share can still ask."""
    fake = _FakeOpenStream()
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    await ensure_user(client, alice_email)
    await ensure_user(client, bob_email)
    doc_id = await make_doc(client, alice_email, "The budget is finalised.")

    await client.post(
        f"/api/v1/documents/{doc_id}/shares",
        json={"email": bob_email, "permission": "view"},
        headers=auth_headers(alice_email),
    )

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "ask", "question": "Is the budget finalised?"},
        headers=auth_headers(bob_email),
    )

    assert response.status_code == 200
    assert parse_sse(response.text)[-1][0] == "done"


async def test_a_view_only_user_may_also_summarise(client: AsyncClient, alice_email, bob_email, monkeypatch):
    monkeypatch.setattr(pipeline_module, "open_stream", _FakeOpenStream())
    await ensure_user(client, alice_email)
    await ensure_user(client, bob_email)
    doc_id = await make_doc(client, alice_email)
    await client.post(
        f"/api/v1/documents/{doc_id}/shares",
        json={"email": bob_email, "permission": "view"},
        headers=auth_headers(alice_email),
    )

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "summarise"},
        headers=auth_headers(bob_email),
    )

    assert response.status_code == 200
    assert parse_sse(response.text)[-1][0] == "done"


async def test_ask_404s_for_someone_with_no_access_at_all(client: AsyncClient, alice_email, bob_email):
    await ensure_user(client, alice_email)
    await ensure_user(client, bob_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "ask", "question": "Anything?"},
        headers=auth_headers(bob_email),
    )

    assert response.status_code == 404


async def test_a_200_page_documents_summary_stays_within_cap(client: AsyncClient, alice_email, monkeypatch):
    """The issue's own scenario, end to end: a 200-page document's summary
    request still reaches Claude with capped, not unbounded, context."""
    fake = _FakeOpenStream()
    monkeypatch.setattr(pipeline_module, "open_stream", fake)

    await ensure_user(client, alice_email)
    two_hundred_pages = "Page content. " * 20_000
    doc_id = await make_doc(client, alice_email, two_hundred_pages)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "summarise"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 200
    assert parse_sse(response.text)[-1][0] == "done"
    _system, user_text = fake.calls[0]
    assert len(user_text) <= DEFAULT_CAPS.whole_document_chars


async def test_ask_requires_a_question(client: AsyncClient, alice_email):
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "ask"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 422


async def test_summarise_rejects_a_question(client: AsyncClient, alice_email):
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/ask",
        json={"mode": "summarise", "question": "Why does this have a question?"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 422
