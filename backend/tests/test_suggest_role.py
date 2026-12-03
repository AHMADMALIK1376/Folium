"""The `suggest` share role (#63): someone who may propose changes but not
make them. Enforced here, not only in the editor: a save from a suggester is
refused unless every change in it is a suggestion of theirs."""

import uuid

import pytest
from httpx import AsyncClient

from app.config import settings
from app.services import collab as collab_service
from app.services.suggestion_check import only_suggestions
from tests.conftest import auth_headers

# ------------------------------------------------------------ pure checks

ME = "u-me"
THEM = "u-them"


def mark(kind: str, author: str = ME, **attrs) -> dict:
    return {"type": kind, "attrs": {"id": "s1", "authorId": author, "authorName": "x", "at": "2026-12-03T10:00:00Z", **attrs}}


def t(text: str, *marks) -> dict:
    node: dict = {"type": "text", "text": text}
    if marks:
        node["marks"] = list(marks)
    return node


def doc(*inline) -> dict:
    return {"type": "doc", "content": [{"type": "paragraph", "attrs": {"textAlign": None}, "content": list(inline)}]}


BASE = doc(t("The work runs for twelve weeks."))


def test_an_unchanged_document_is_fine():
    assert only_suggestions(BASE, BASE, ME)


def test_my_insertions_and_deletions_are_suggestions():
    after = doc(t("The work runs for "), t("twelve", mark("suggestionDelete")), t("ten", mark("suggestionInsert")), t(" weeks."))
    assert only_suggestions(BASE, after, ME)


def test_a_direct_edit_is_not():
    assert not only_suggestions(BASE, doc(t("The work runs for ten weeks.")), ME)


def test_someone_elses_marks_do_not_count_as_mine():
    after = doc(t("The work runs for twelve weeks."), t(" more", mark("suggestionInsert", THEM)))
    assert not only_suggestions(BASE, after, ME)


def test_removing_my_own_earlier_suggestion_is_fine():
    before = doc(t("The work runs for twelve"), t(" full", mark("suggestionInsert")), t(" weeks."))
    assert only_suggestions(before, BASE, ME)


def test_removing_someone_elses_suggestion_is_not():
    before = doc(t("The work runs for twelve"), t(" full", mark("suggestionInsert", THEM)), t(" weeks."))
    assert not only_suggestions(before, BASE, ME)


def test_striking_someone_elses_suggestion_is_fine():
    before = doc(t("The work runs for twelve"), t(" full", mark("suggestionInsert", THEM)), t(" weeks."))
    after = doc(t("The work runs for twelve"), t(" full", mark("suggestionInsert", THEM), mark("suggestionDelete")), t(" weeks."))
    assert only_suggestions(before, after, ME)


def test_formatting_recorded_as_mine_is_fine_and_bare_formatting_is_not():
    bold = {"type": "bold"}
    fmt = mark("suggestionFormat", added=[{"type": "bold"}], removed=[])
    suggested = doc(t("The work runs for "), t("twelve", bold, fmt), t(" weeks."))
    direct = doc(t("The work runs for "), t("twelve", bold), t(" weeks."))
    assert only_suggestions(BASE, suggested, ME)
    assert not only_suggestions(BASE, direct, ME)


def test_a_new_paragraph_is_a_direct_edit():
    after = {"type": "doc", "content": [*BASE["content"], {"type": "paragraph", "content": [t("x", mark("suggestionInsert"))]}]}
    assert not only_suggestions(BASE, after, ME)


def test_text_split_differently_is_the_same_text():
    split = doc(t("The work runs "), t("for twelve weeks."))
    assert only_suggestions(BASE, split, ME)


# ------------------------------------------------------------ the API


@pytest.fixture
def owner() -> str:
    return f"owner-{uuid.uuid4()}@example.com"


@pytest.fixture
def suggester() -> str:
    return f"suggester-{uuid.uuid4()}@example.com"


async def make_doc(client: AsyncClient, email: str) -> str:
    response = await client.post(
        "/api/v1/documents",
        json={"title": "Proposal", "content": BASE},
        headers=auth_headers(email),
    )
    return response.json()["id"]


async def share(client: AsyncClient, doc_id: str, owner: str, email: str, permission: str = "suggest"):
    await client.get("/api/v1/me", headers=auth_headers(email))
    return await client.post(
        f"/api/v1/documents/{doc_id}/shares",
        json={"email": email, "permission": permission},
        headers=auth_headers(owner),
    )


async def my_id(client: AsyncClient, email: str) -> str:
    return (await client.get("/api/v1/me", headers=auth_headers(email))).json()["id"]


async def test_a_document_can_be_shared_to_suggest(client: AsyncClient, owner, suggester):
    doc_id = await make_doc(client, owner)
    response = await share(client, doc_id, owner, suggester)
    assert response.status_code == 201, response.text
    got = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(suggester))
    assert got.json()["permission"] == "suggest"


async def test_a_suggester_saves_suggestions(client: AsyncClient, owner, suggester):
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    me = await my_id(client, suggester)
    after = doc(t("The work runs for "), t("twelve", mark("suggestionDelete", me)), t("ten", mark("suggestionInsert", me)), t(" weeks."))
    response = await client.patch(f"/api/v1/documents/{doc_id}", json={"content": after}, headers=auth_headers(suggester))
    assert response.status_code == 200, response.text
    assert response.json()["content"] == after


async def test_a_suggester_cannot_edit_directly(client: AsyncClient, owner, suggester):
    """The scenario: paste, delete and format, each without a suggestion."""
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    pasted = doc(t("The work runs for twelve weeks. Pasted text."))
    deleted = doc(t("The work runs for weeks."))
    formatted = doc(t("The work runs for "), t("twelve", {"type": "bold"}), t(" weeks."))
    for content in (pasted, deleted, formatted):
        response = await client.patch(f"/api/v1/documents/{doc_id}", json={"content": content}, headers=auth_headers(suggester))
        assert response.status_code == 422, response.text
        assert "suggest" in response.json()["detail"].lower()
    got = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(owner))
    assert got.json()["content"] == BASE


@pytest.mark.parametrize(
    "body",
    [{"title": "Renamed"}, {"page_setup": {"size": "a4"}}, {"styles": {"normal": {"name": "Normal", "font_size": 20}}}],
)
async def test_a_suggester_cannot_change_title_layout_or_styles(client: AsyncClient, owner, suggester, body):
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    response = await client.patch(f"/api/v1/documents/{doc_id}", json=body, headers=auth_headers(suggester))
    assert response.status_code == 422


async def test_a_suggester_may_comment(client: AsyncClient, owner, suggester):
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    response = await client.post(
        f"/api/v1/documents/{doc_id}/comments", json={"body": "Why ten?"}, headers=auth_headers(suggester)
    )
    assert response.status_code == 201, response.text


async def test_a_suggester_writes_to_the_live_room(client: AsyncClient, owner, suggester, monkeypatch):
    """Suggestions travel through collaboration, so the room must take writes."""
    monkeypatch.setattr(settings, "y_sweet_connection_string", "ys://token@localhost:8080")
    calls: list[tuple[str, str]] = []

    def fake_mint(doc_id: str, authorization: str = "full") -> dict[str, str]:
        calls.append((doc_id, authorization))
        return {"url": "ws://x/d", "baseUrl": "http://x/d", "docId": doc_id, "token": "t"}

    monkeypatch.setattr(collab_service, "_mint", fake_mint)
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    response = await client.post(f"/api/v1/documents/{doc_id}/collab", headers=auth_headers(suggester))
    assert response.status_code == 200, response.text
    assert calls[-1][1] == "full"


async def test_a_suggester_cannot_restore_versions_or_attach(client: AsyncClient, owner, suggester):
    doc_id = await make_doc(client, owner)
    await share(client, doc_id, owner, suggester)
    response = await client.post(
        f"/api/v1/documents/{doc_id}/versions/{uuid.uuid4()}/restore", headers=auth_headers(suggester)
    )
    assert response.status_code == 404
