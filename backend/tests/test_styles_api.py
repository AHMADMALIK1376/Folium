"""Paragraph styles: stored, validated, carried on a copy.

documents.styles is jsonb, which enforces nothing; app/schemas/styles.py is
what stands between a typo and a style that never applies. So, as for page
setup, most of what is worth testing is what gets refused.
"""

import uuid

import pytest
from httpx import AsyncClient

from tests.conftest import auth_headers

STYLES = {
    "normal": {"name": "Normal"},
    "heading2": {
        "name": "Heading 2",
        "based_on": "normal",
        "font_family": "Inter, sans-serif",
        "font_size": 14,
        "font_weight": 600,
        "color": "#1f1a1a",
        "space_before": 18,
        "space_after": 6,
        "line_height": 1.3,
        "keep_with_next": True,
    },
}


@pytest.fixture
def email() -> str:
    return f"styles-{uuid.uuid4()}@example.com"


async def make_doc(client: AsyncClient, email: str) -> str:
    response = await client.post(
        "/api/v1/documents",
        json={"title": "Styled", "content": {"type": "doc", "content": []}},
        headers=auth_headers(email),
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


async def test_a_new_document_uses_the_default_styles(client: AsyncClient, email: str):
    doc_id = await make_doc(client, email)
    response = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(email))
    assert response.json()["styles"] is None


async def test_styles_are_saved_and_returned(client: AsyncClient, email: str):
    doc_id = await make_doc(client, email)

    response = await client.patch(
        f"/api/v1/documents/{doc_id}", json={"styles": STYLES}, headers=auth_headers(email)
    )
    assert response.status_code == 200, response.text

    again = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(email))
    assert again.json()["styles"] == STYLES


async def test_styles_survive_a_content_only_save(client: AsyncClient, email: str):
    doc_id = await make_doc(client, email)
    await client.patch(f"/api/v1/documents/{doc_id}", json={"styles": STYLES}, headers=auth_headers(email))

    await client.patch(
        f"/api/v1/documents/{doc_id}",
        json={"content": {"type": "doc", "content": []}},
        headers=auth_headers(email),
    )

    again = await client.get(f"/api/v1/documents/{doc_id}", headers=auth_headers(email))
    assert again.json()["styles"] == STYLES


async def test_a_copy_keeps_the_styles(client: AsyncClient, email: str):
    # Templates carry their styles to the documents made from them.
    doc_id = await make_doc(client, email)
    await client.patch(f"/api/v1/documents/{doc_id}", json={"styles": STYLES}, headers=auth_headers(email))

    response = await client.post(f"/api/v1/documents/{doc_id}/duplicate", headers=auth_headers(email))
    assert response.status_code == 201, response.text
    assert response.json()["styles"] == STYLES


@pytest.mark.parametrize(
    "bad",
    [
        {"Heading 2": {"name": "Heading 2"}},  # ids are slugs
        {"h2": {"name": ""}},
        {"h2": {"name": "H2", "font_size": 400}},
        {"h2": {"name": "H2", "font_weight": 650}},
        {"h2": {"name": "H2", "color": "red"}},
        {"h2": {"name": "H2", "font_family": "Inter; } body { display: none"}},
        {"h2": {"name": "H2", "based_on": "missing"}},
        {"h2": {"name": "H2", "colour": "#000000"}},  # misspelled keys are refused
        {f"s{i}": {"name": "x"} for i in range(51)},
    ],
)
async def test_nonsense_styles_are_refused(client: AsyncClient, email: str, bad: dict):
    doc_id = await make_doc(client, email)
    response = await client.patch(
        f"/api/v1/documents/{doc_id}", json={"styles": bad}, headers=auth_headers(email)
    )
    assert response.status_code == 422


async def test_numbered_headings_are_saved(client: AsyncClient, email: str):
    """Heading numbering (#60) is a style option: it saves with the styles."""
    doc_id = await make_doc(client, email)
    styles = {"heading1": {"name": "Heading 1", "numbered": True}, "heading2": {"name": "Heading 2", "numbered": True}}
    response = await client.patch(
        f"/api/v1/documents/{doc_id}", json={"styles": styles}, headers=auth_headers(email)
    )
    assert response.status_code == 200, response.text
    assert response.json()["styles"] == styles


async def test_numbered_must_be_true_or_false(client: AsyncClient, email: str):
    doc_id = await make_doc(client, email)
    response = await client.patch(
        f"/api/v1/documents/{doc_id}",
        json={"styles": {"heading1": {"name": "Heading 1", "numbered": "1.1"}}},
        headers=auth_headers(email),
    )
    assert response.status_code == 422
