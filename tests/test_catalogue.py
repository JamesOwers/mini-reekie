"""Regression tests for catalogue validation and monitoring."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from mini_reekie.catalogue import load_catalogue
from mini_reekie.models import Activity
from mini_reekie.watch import fingerprint


def test_canonical_catalogue() -> None:
    """Ensure canonical records and references remain valid."""
    catalogue = load_catalogue(Path("data/catalogue.json"))
    assert len(catalogue.activities) >= 20
    assert any(a.visit_status == "visited" for a in catalogue.activities)
    assert any(a.category == "music" for a in catalogue.activities)


def test_unvisited_review() -> None:
    """Prevent presenting a fabricated personal endorsement."""
    with pytest.raises(ValidationError):
        Activity.model_validate(
            {
                "id": "sample",
                "name": "Sample",
                "category": "music",
                "kind": "event",
                "visit_status": "not-yet-visited",
                "review": {"stars": 5},
                "description": "Sample",
                "sources": ["a"],
            }
        )


def test_fingerprint() -> None:
    """Ignore scripts and whitespace but detect changed visible facts."""
    assert fingerprint("<p>Open  9am</p><script>a</script>") == fingerprint(
        "<p>Open 9am</p><script>b</script>"
    )
    assert fingerprint("<p>Open 9am</p>") != fingerprint("<p>Open 10am</p>")


def test_age_evidence() -> None:
    """Keep suitability independent from admission and reject invalid evidence."""
    park = next(item for item in load_catalogue().activities if item.id == "weehailes")
    assert park.practical_age and park.practical_age.min_months == 12
    assert park.provider_age and park.provider_age.min_months == 36
    assert park.admission_age and park.admission_age.max_months == 191
    for invalid in (
        {"provider_age": {"source": "missing", "min_months": 3}},
        {"admission_age": {"source": "weehailes"}},
        {"provider_age": {"source": "weehailes", "min_months": 20, "max_months": 10}},
        {"visit_status": "unknown"},
    ):
        with pytest.raises(ValidationError):
            Activity.model_validate({**park.model_dump(), **invalid})
