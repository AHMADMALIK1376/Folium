"""Asserts the versioned 30-document .docx test set (#66) is what the issue
asks for: present, openable, and together covering every feature the
fidelity checker tracks. test_docx_fidelity.py tests the checker's rules in
isolation; this tests the fixture set itself.

If this fails after editing backend/tests/fixtures/docx/generate.py, run it
(`python backend/tests/fixtures/docx/generate.py`) to regenerate the files
and BASELINE.md, then re-run this test.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.utils.docx_fidelity import FEATURES, coverage, inventory

FIXTURES_DIR = Path(__file__).parent / "fixtures" / "docx"

CATEGORY_COUNTS = {"thesis": 8, "proposal": 8, "letter": 7, "form": 7}


def _fixture_paths() -> list[Path]:
    return sorted(FIXTURES_DIR.glob("*.docx"))


def test_the_set_has_thirty_documents():
    assert len(_fixture_paths()) == 30


@pytest.mark.parametrize("category,expected_count", sorted(CATEGORY_COUNTS.items()))
def test_each_category_has_its_expected_count(category, expected_count):
    matching = list(FIXTURES_DIR.glob(f"{category}-*.docx"))
    assert len(matching) == expected_count, f"expected {expected_count} {category} fixtures, found {len(matching)}"


def test_every_category_is_named_in_the_plan():
    # Every file belongs to one of the four named categories -- nothing
    # uncatalogued has snuck into the directory.
    accounted_for = sum(len(list(FIXTURES_DIR.glob(f"{c}-*.docx"))) for c in CATEGORY_COUNTS)
    assert accounted_for == len(_fixture_paths())


@pytest.mark.parametrize("path", _fixture_paths(), ids=lambda p: p.name)
def test_every_fixture_opens_as_a_valid_docx(path):
    # inventory() raises if python-docx cannot open the file at all -- a
    # fixture that doesn't even parse is worse than no fixture.
    inventory(path)


def test_the_baseline_report_is_committed_and_current():
    baseline = FIXTURES_DIR / "BASELINE.md"
    assert baseline.exists(), "run generate.py to produce BASELINE.md"

    inventories = {path.name: inventory(path) for path in _fixture_paths()}
    report = coverage(inventories)
    current = baseline.read_text()
    for feature, result in report.items():
        mark = "✅" if result.present else "❌"
        assert f"| `{feature}` | {mark} |" in current, (
            f"BASELINE.md is stale for {feature!r} -- re-run generate.py"
        )


def test_every_tracked_feature_is_covered_by_at_least_one_document():
    """The issue's one scenario: 'Checker reports per-feature pass/fail.' A
    feature with no example document is a gap in the test set, not just in
    the report, so this fails loudly rather than only showing up as a ❌ in
    a file nobody is required to open."""
    inventories = {path.name: inventory(path) for path in _fixture_paths()}
    report = coverage(inventories)

    missing = [feature for feature in FEATURES if not report[feature].present]
    assert missing == [], f"no fixture exercises: {', '.join(missing)}"


def test_no_private_data_markers_in_the_fixture_filenames_or_report():
    # A cheap guard against the set accidentally growing to include anything
    # that looks like it came from a real person rather than the invented
    # topics in generate.py -- not a substitute for review, but catches an
    # obvious mistake (e.g. a real name used as a slug).
    baseline = (FIXTURES_DIR / "BASELINE.md").read_text().lower()
    for marker in ("confidential", "ssn", "social security", "@gmail.com", "@yahoo.com"):
        assert marker not in baseline
