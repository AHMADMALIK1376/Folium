"""Named versions and the automatic Review applied version (#65).

The rule this step must keep: restoring a version never deletes later
versions. Named versions go further and are never pruned at all.
"""

import uuid
from datetime import timedelta

import pytest
from httpx import AsyncClient

from app.services import versions as versions_service
from tests.conftest import auth_headers


def doc_content(text: str) -> dict:
    return {"type": "doc", "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}]}


@pytest.fixture
def owner() -> str:
    return f"owner-{uuid.uuid4()}@example.com"


@pytest.fixture
def every_save(monkeypatch):
    """Every content save makes a version, for tests that need several."""
    monkeypatch.setattr(versions_service, "SNAPSHOT_INTERVAL", timedelta(0))


async def make_doc(client: AsyncClient, email: str, text: str = "first draft") -> str:
    response = await client.post(
        "/api/v1/documents", json={"title": "Versioned", "content": doc_content(text)}, headers=auth_headers(email)
    )
    return response.json()["id"]


async def save(client: AsyncClient, doc_id: str, email: str, text: str, **extra):
    return await client.patch(
        f"/api/v1/documents/{doc_id}", json={"content": doc_content(text), **extra}, headers=auth_headers(email)
    )


async def history(client: AsyncClient, doc_id: str, email: str) -> list[dict]:
    response = await client.get(f"/api/v1/documents/{doc_id}/versions", headers=auth_headers(email))
    assert response.status_code == 200, response.text
    return response.json()


async def name_current(client: AsyncClient, doc_id: str, email: str, label: str):
    return await client.post(f"/api/v1/documents/{doc_id}/versions", json={"label": label}, headers=auth_headers(email))


async def text_of(client: AsyncClient, doc_id: str, email: str) -> str:
    got = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(email))
    return got.json()["content"]["content"][0]["content"][0]["text"]


async def test_name_the_current_version(client: AsyncClient, owner):
    doc_id = await make_doc(client, owner)
    response = await name_current(client, doc_id, owner, "  Sent to Acme  ")
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["label"] == "Sent to Acme"
    assert body["kind"] == "named"
    [listed] = await history(client, doc_id, owner)
    assert listed["label"] == "Sent to Acme" and listed["kind"] == "named"
    version = await client.get(f"/api/v1/documents/{doc_id}/versions/{body['id']}", headers=auth_headers(owner))
    assert version.json()["content"] == doc_content("first draft")


async def test_rename_and_remove_a_name(client: AsyncClient, owner, every_save):
    doc_id = await make_doc(client, owner)
    await save(client, doc_id, owner, "second")
    [auto] = await history(client, doc_id, owner)
    assert auto["kind"] == "auto" and auto["label"] is None

    url = f"/api/v1/documents/{doc_id}/versions/{auto['id']}"
    renamed = await client.patch(url, json={"label": "Before the call"}, headers=auth_headers(owner))
    assert renamed.status_code == 200, renamed.text
    assert (renamed.json()["label"], renamed.json()["kind"]) == ("Before the call", "named")

    cleared = await client.patch(url, json={"label": None}, headers=auth_headers(owner))
    assert (cleared.json()["label"], cleared.json()["kind"]) == (None, "auto")


@pytest.mark.parametrize("label", ["", "   ", "x" * 121])
async def test_a_name_must_be_a_name(client: AsyncClient, owner, label):
    doc_id = await make_doc(client, owner)
    assert (await name_current(client, doc_id, owner, label)).status_code == 422


async def test_only_owners_and_editors_name_versions(client: AsyncClient, owner):
    doc_id = await make_doc(client, owner)
    for permission in ("view", "comment", "suggest"):
        guest = f"{permission}-{uuid.uuid4()}@example.com"
        await client.get("/api/v1/me", headers=auth_headers(guest))
        await client.post(
            f"/api/v1/documents/{doc_id}/shares", json={"email": guest, "permission": permission}, headers=auth_headers(owner)
        )
        assert (await name_current(client, doc_id, guest, "Mine")).status_code == 404
    editor = f"editor-{uuid.uuid4()}@example.com"
    await client.get("/api/v1/me", headers=auth_headers(editor))
    await client.post(f"/api/v1/documents/{doc_id}/shares", json={"email": editor, "permission": "edit"}, headers=auth_headers(owner))
    assert (await name_current(client, doc_id, editor, "Editor's")).status_code == 201


async def test_named_versions_are_never_pruned(client: AsyncClient, owner, every_save, monkeypatch):
    monkeypatch.setattr(versions_service, "MAX_VERSIONS_PER_DOCUMENT", 3)
    doc_id = await make_doc(client, owner, "v0")
    named = (await name_current(client, doc_id, owner, "Keep me")).json()
    for i in range(1, 7):
        await save(client, doc_id, owner, f"v{i}")
    listed = await history(client, doc_id, owner)
    assert named["id"] in {v["id"] for v in listed}
    assert sum(1 for v in listed if v["kind"] != "named") == 3


async def test_restoring_never_deletes_later_versions(client: AsyncClient, owner, every_save, monkeypatch):
    """The rule, at the edge: a full history, restoring the oldest."""
    monkeypatch.setattr(versions_service, "MAX_VERSIONS_PER_DOCUMENT", 4)
    doc_id = await make_doc(client, owner, "v0")
    for i in range(1, 5):
        await save(client, doc_id, owner, f"v{i}")
    before = await history(client, doc_id, owner)
    oldest = before[-1]
    later = {v["id"] for v in before if v["created_at"] > oldest["created_at"]}

    response = await client.post(f"/api/v1/documents/{doc_id}/versions/{oldest['id']}/restore", headers=auth_headers(owner))
    assert response.status_code == 200, response.text
    after = await history(client, doc_id, owner)
    assert later <= {v["id"] for v in after}
    # What was there before the restore is the newest version, marked as such.
    assert after[0]["kind"] == "restore"


async def test_scenario_name_restore_restore_back(client: AsyncClient, owner, every_save):
    doc_id = await make_doc(client, owner, "Sent to Acme text")
    named = (await name_current(client, doc_id, owner, "Sent to Acme")).json()
    await save(client, doc_id, owner, "Edited afterwards")

    # Restore the named version.
    await client.post(f"/api/v1/documents/{doc_id}/versions/{named['id']}/restore", headers=auth_headers(owner))
    assert await text_of(client, doc_id, owner) == "Sent to Acme text"

    # Restore back: the version the restore made holds what was there.
    newest = (await history(client, doc_id, owner))[0]
    assert newest["kind"] == "restore"
    assert newest["label"] == "Before restoring “Sent to Acme”"
    await client.post(f"/api/v1/documents/{doc_id}/versions/{newest['id']}/restore", headers=auth_headers(owner))
    assert await text_of(client, doc_id, owner) == "Edited afterwards"

    # Nothing was lost along the way, and the named one is still there.
    assert named["id"] in {v["id"] for v in await history(client, doc_id, owner)}


async def test_review_applied_saves_before_and_after(client: AsyncClient, owner):
    doc_id = await make_doc(client, owner, "Before review")
    # A save within the interval would normally make no version; a review always does.
    await save(client, doc_id, owner, "Typing")
    response = await save(client, doc_id, owner, "After review", review={"accepted": 3, "rejected": 1})
    assert response.status_code == 200, response.text
    newest, before = (await history(client, doc_id, owner))[:2]
    assert (newest["kind"], newest["label"]) == ("review", "3 accepted, 1 rejected")
    assert before["kind"] == "before_review"
    got = await client.get(f"/api/v1/documents/{doc_id}/versions/{newest['id']}", headers=auth_headers(owner))
    assert got.json()["content"] == doc_content("After review")
    got = await client.get(f"/api/v1/documents/{doc_id}/versions/{before['id']}", headers=auth_headers(owner))
    assert got.json()["content"] == doc_content("Typing")


@pytest.mark.parametrize("review", [{"accepted": -1, "rejected": 0}, {"accepted": 0, "rejected": 0}, {"accepted": "x"}])
async def test_a_review_summary_must_make_sense(client: AsyncClient, owner, review):
    doc_id = await make_doc(client, owner)
    assert (await save(client, doc_id, owner, "x", review=review)).status_code == 422
