"""POST /documents/{id}/ai/rewrite over real HTTP, with Claude itself
replaced -- the service-level behaviour is test_ai_rewrite_service.py's job;
this is the routing, permission and wire-shape layer above it.
"""

import json
import uuid
from dataclasses import dataclass

import pytest
from httpx import AsyncClient
from pydantic import SecretStr

from app.config import settings
from app.services.ai import pipeline as pipeline_module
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
    def __call__(self, *, system: str, user_text: str):
        return self

    async def __aenter__(self):
        return _FakeStream(["A rewritten ", "sentence."])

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
    monkeypatch.setattr(pipeline_module, "open_stream", _FakeOpenStream())


async def ensure_user(client: AsyncClient, email: str) -> None:
    await client.get("/api/v1/me", headers=auth_headers(email))


async def make_doc(client: AsyncClient, email: str) -> str:
    response = await client.post(
        "/api/v1/documents",
        json={
            "title": "Doc",
            "content": {
                "type": "doc",
                "content": [
                    {
                        "type": "paragraph",
                        "content": [{"type": "text", "text": "Some text to rewrite."}],
                    }
                ],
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
        name = lines[0].removeprefix("event: ")
        data = json.loads(lines[1].removeprefix("data: "))
        events.append((name, data))
    return events


async def test_rewrite_streams_deltas_then_done(client: AsyncClient, alice_email):
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(response.text)
    assert events[0] == ("delta", {"text": "A rewritten "})
    assert events[1] == ("delta", {"text": "sentence."})
    assert events[2][0] == "done"
    assert events[2][1]["usage"] == {"input": 5, "output": 2}


async def test_rewrite_404s_for_a_document_the_caller_cannot_see(
    client: AsyncClient, alice_email, bob_email
):
    await ensure_user(client, alice_email)
    await ensure_user(client, bob_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
        headers=auth_headers(bob_email),
    )

    assert response.status_code == 404


async def test_a_viewer_may_preview_a_rewrite(client: AsyncClient, alice_email, bob_email):
    """Nothing here writes to the document, so view access is enough --
    matching the PRD's own "view-only ... can ask questions" rule."""
    await ensure_user(client, alice_email)
    await ensure_user(client, bob_email)
    doc_id = await make_doc(client, alice_email)

    await client.post(
        f"/api/v1/documents/{doc_id}/shares",
        json={"email": bob_email, "permission": "view"},
        headers=auth_headers(alice_email),
    )

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
        headers=auth_headers(bob_email),
    )

    assert response.status_code == 200
    assert parse_sse(response.text)[-1][0] == "done"


async def test_rewrite_requires_sign_in(client: AsyncClient, alice_email):
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
    )

    assert response.status_code == 401


async def test_the_kill_switch_is_reported_as_an_sse_error_not_a_different_status(
    client: AsyncClient, alice_email, monkeypatch
):
    """A client that calls this endpoint directly while AI is off still gets
    a normal 200 stream -- GET /features is how the UI avoids ever being in
    this position, not a status code this endpoint has to improvise."""
    monkeypatch.setattr(settings, "ai_enabled", False)
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 200
    assert parse_sse(response.text) == [("error", {"code": "ai_disabled"})]


async def test_limit_reached_is_reported_as_an_sse_error(
    client: AsyncClient, alice_email, monkeypatch
):
    monkeypatch.setattr(settings, "ai_daily_limit", 0)
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 0, "to": 10}, "instruction": "shorter"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 200
    events = parse_sse(response.text)
    assert events[0][0] == "error"
    assert events[0][1]["code"] == "limit_reached"
    assert "resets_at" in events[0][1]


async def test_a_malformed_selection_is_rejected_before_any_ai_work(
    client: AsyncClient, alice_email
):
    await ensure_user(client, alice_email)
    doc_id = await make_doc(client, alice_email)

    response = await client.post(
        f"/api/v1/documents/{doc_id}/ai/rewrite",
        json={"selection": {"from": 10, "to": 2}, "instruction": "shorter"},
        headers=auth_headers(alice_email),
    )

    assert response.status_code == 422
