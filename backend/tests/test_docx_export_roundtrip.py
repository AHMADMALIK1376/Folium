"""The issue's own acceptance bar for #68: "Round-trip test >= 90% on the
fixture set." Runs every one of the 30 `.docx` fixtures built for #66/#67
through `docx_import.import_docx()` and back out through
`docx_export.export_docx()`, then compares `docx_fidelity.inventory()` on the
original file against the round-tripped one, feature by feature, exactly the
way #67's own fidelity report already does for import alone.

A mismatch here is not automatically a regression to chase: `section_breaks`
is a known, pre-existing gap (`docx_import.py` does not yet read a source
file's own multiple sections, #67, out of scope for this issue) carried
forward from the round-trip's import half, not introduced by export. The test
pins that specific, already-understood shortfall by name so a *new* kind of
mismatch still fails the test, and documents why in the assertion message
rather than silently loosening the bar.
"""

from __future__ import annotations

import tempfile
from pathlib import Path

import pytest

from app.schemas.page_setup import PageSetup
from app.schemas.styles import merged_with_defaults
from app.utils.docx_export import export_docx
from app.utils.docx_fidelity import FEATURES, inventory
from app.utils.docx_import import import_docx

FIXTURES = sorted((Path(__file__).parent / "fixtures" / "docx").glob("*.docx"))

# `docx_import.py` has no multi-section support yet (pre-existing #67 gap, not
# this issue's to fix) so a source file's second-and-later sections are
# flattened on import, and `sectionBreak` can never come back on export.
KNOWN_GAPS = {"section_breaks"}


def _round_trip(path: Path) -> bytes:
    result = import_docx(path.read_bytes())
    images = {img.placeholder: img.data for img in result.images}
    page_setup = PageSetup(header_footer=result.header_footer) if result.header_footer else PageSetup()
    return export_docx(
        result.content, styles=merged_with_defaults(None), page_setup=page_setup, images=images
    )


@pytest.mark.parametrize("path", FIXTURES, ids=[p.stem for p in FIXTURES])
def test_round_trip_does_not_crash_and_stays_openable(path: Path):
    data = _round_trip(path)

    with tempfile.NamedTemporaryFile(suffix=".docx") as f:
        f.write(data)
        f.flush()
        inventory(f.name)  # python-docx opening it, and inventory() walking it, must not raise


def test_round_trip_hits_at_least_ninety_percent_feature_fidelity():
    assert FIXTURES, "fixture generation must have run before this test"

    total = 0
    matched = 0
    unexpected: list[str] = []

    for path in FIXTURES:
        original = inventory(path)
        with tempfile.NamedTemporaryFile(suffix=".docx") as f:
            f.write(_round_trip(path))
            f.flush()
            roundtripped = inventory(f.name)

        for feature in FEATURES:
            total += 1
            before, after = original[feature], roundtripped[feature]
            ok = (before == after) if isinstance(before, int) else (bool(before) == bool(after))
            if ok:
                matched += 1
            elif feature not in KNOWN_GAPS:
                unexpected.append(f"{path.name}: {feature} {before!r} -> {after!r}")

    rate = matched / total
    assert not unexpected, f"unexpected fidelity loss (not one of {KNOWN_GAPS}): {unexpected}"
    assert rate >= 0.90, f"round-trip fidelity {rate:.1%} is below the issue's 90% bar"
