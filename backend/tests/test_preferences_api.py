"""A person's preferences (#61): GET/PUT /api/v1/users/me/preferences.

One row per user, made the first time it is read. Autoformat is the first
thing kept here: which rules are off, and which have already said so in a
toast. Both follow the person into every document and every browser.
"""

import uuid

import pytest
from httpx import AsyncClient

from tests.conftest import auth_headers

URL = "/api/v1/users/me/preferences"
DEFAULTS = {"autoformat": {"off": [], "announced": []}}


@pytest.fixture
def email() -> str:
    return f"prefs-{uuid.uuid4()}@example.com"


async def test_a_new_person_gets_the_defaults(client: AsyncClient, email: str):
    response = await client.get(URL, headers=auth_headers(email))
    assert response.status_code == 200, response.text
    assert response.json() == DEFAULTS


async def test_preferences_are_saved_and_returned(client: AsyncClient, email: str):
    prefs = {"autoformat": {"off": ["orderedList"], "announced": ["orderedList", "bold"]}}
    response = await client.put(URL, json=prefs, headers=auth_headers(email))
    assert response.status_code == 200, response.text
    assert response.json() == prefs

    again = await client.get(URL, headers=auth_headers(email))
    assert again.json() == prefs


async def test_they_are_one_persons_own(client: AsyncClient, email: str):
    await client.put(URL, json={"autoformat": {"off": ["bold"], "announced": []}}, headers=auth_headers(email))
    other = await client.get(URL, headers=auth_headers(f"other-{email}"))
    assert other.json() == DEFAULTS


async def test_a_missing_section_means_its_defaults(client: AsyncClient, email: str):
    response = await client.put(URL, json={}, headers=auth_headers(email))
    assert response.status_code == 200
    assert response.json() == DEFAULTS


async def test_repeats_are_kept_once(client: AsyncClient, email: str):
    response = await client.put(
        URL, json={"autoformat": {"off": ["bold", "bold"], "announced": []}}, headers=auth_headers(email)
    )
    assert response.json()["autoformat"]["off"] == ["bold"]


@pytest.mark.parametrize(
    "bad",
    [
        {"autoformat": {"off": ["not a rule!"], "announced": []}},
        {"autoformat": {"off": ["x" * 41], "announced": []}},
        {"autoformat": {"off": [f"r{i}" for i in range(51)], "announced": []}},
        {"autoformat": {"off": "bold", "announced": []}},
        {"autoformat": {"of": [], "announced": []}},  # misspelled keys are refused
        {"theme": "dark"},  # not a preference yet
    ],
)
async def test_nonsense_is_refused(client: AsyncClient, email: str, bad: dict):
    response = await client.put(URL, json=bad, headers=auth_headers(email))
    assert response.status_code == 422


async def test_signed_out_is_refused(client: AsyncClient):
    assert (await client.get(URL)).status_code == 401
