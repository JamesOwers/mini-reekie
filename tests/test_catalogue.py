"""Regression tests for catalogue validation and monitoring."""

from datetime import date
from pathlib import Path

import pytest
from pydantic import ValidationError

from mini_reekie.catalogue import load_catalogue
from mini_reekie.models import Activity, OpeningRule, Venue
from mini_reekie.watch import course_reminders, fingerprint, hours_reminders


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


def test_opening_hours() -> None:
    """Validate evidence and split days without confusing overrides with duplicates."""
    rule = {"source": "s", "days": ["Wed"], "status": "open", "intervals": ["09:00-12:00"]}
    venue = {"id": "v", "name": "Venue", "area": "East", "sources": ["s"]}
    special = {
        "source": "s",
        "days": ["Wed"],
        "status": "appointment",
        "valid_from": "2027-01-06",
        "valid_until": "2027-01-06",
    }
    Venue.model_validate({**venue, "opening_hours": [rule, special]})
    for invalid in (
        {"days": []},
        {"days": ["Wed", "Wed"]},
        {"intervals": ["10:00-09:00"]},
        {"intervals": ["10:00-25:00"]},
        {"intervals": ["10:00-12:00", "11:00-13:00"]},
        {"status": "closed"},
        {"valid_from": "2027-01-06"},
        {"valid_from": "2027-02-01", "valid_until": "2027-01-01"},
    ):
        with pytest.raises(ValidationError):
            OpeningRule.model_validate({**rule, **invalid})
    for rules in ([rule, rule], [special, special], [{**rule, "source": "other"}]):
        with pytest.raises(ValidationError):
            Venue.model_validate({**venue, "opening_hours": rules})


def test_seasonal_hours_reminder() -> None:
    """Prompt on expiry without sending the same daily message twice."""
    catalogue = load_catalogue()
    garden = next(v for v in catalogue.venues if v.id == "botanics-venue")
    garden.opening_hours = [
        OpeningRule.model_validate(
            {
                "source": "botanics",
                "days": ["Sun"],
                "status": "closed",
                "valid_from": "2027-01-03",
                "valid_until": "2027-01-10",
            }
        )
    ]
    state: dict[str, str] = {}
    first = hours_reminders(catalogue, state, date(2027, 1, 3))
    assert any("Hours end 2027-01-10" in line for line in first)
    assert not hours_reminders(catalogue, state, date(2027, 1, 4))


def test_group_references() -> None:
    """Reject dangling, duplicate and incorrectly typed grouping references."""
    catalogue = load_catalogue()
    data = catalogue.model_dump()
    for field, key in (
        ("provider_id", "missing"),
        ("provider_id", "bookbug"),
        ("programme_id", "edinburgh-libraries"),
        ("programme_id", "missing"),
    ):
        listing = {**data["activities"][0], field: key}
        with pytest.raises(ValidationError, match="Unknown"):
            type(catalogue).model_validate({**data, "activities": [listing]})
    with pytest.raises(ValidationError, match="Duplicate stable ID"):
        type(catalogue).model_validate({**data, "groups": data["groups"] * 2})


def test_cross_venue_groups() -> None:
    """Keep provider, programme and venue independent when sharing a programme."""
    sessions = [a for a in load_catalogue().activities if a.programme_id == "bookbug"]
    assert {"edinburgh-libraries", "national-library-of-scotland"} <= {
        a.provider_id for a in sessions
    }
    assert {"bookbug-venue", "central-library"} <= {a.venue_id for a in sessions}


def test_course_term_end() -> None:
    """Prompt once for each timetable a week before the final published term ends."""
    catalogue = load_catalogue()
    source = next(s for s in catalogue.sources if s.id == "commie-swim-nippers")
    catalogue.sources = [source]
    state: dict[str, str] = {}
    slots = next(a.weekly for a in catalogue.activities if a.id == source.id)
    for slot in slots:
        slot.valid_until = date(2027, 4, 4)
    assert not course_reminders(catalogue, state, date(2027, 3, 27))
    assert len(course_reminders(catalogue, state, date(2027, 3, 28))) == 1
    assert not course_reminders(catalogue, state, date(2027, 4, 5))
    slots[0].valid_until = date(2027, 6, 27)
    assert len(course_reminders(catalogue, state, date(2027, 6, 20))) == 1


def test_course_review_cycle() -> None:
    """A shared timetable prompts once, then resets on actual editorial review."""
    catalogue = load_catalogue()
    source = next(s for s in catalogue.sources if s.id == "merbabies-swimphony")
    source.reviewed = date(2027, 1, 1)
    catalogue.sources = [source]
    state: dict[str, str] = {}
    assert not course_reminders(catalogue, state, date(2027, 1, 30))
    assert len(course_reminders(catalogue, state, date(2027, 1, 31))) == 1
    assert not course_reminders(catalogue, state, date(2027, 2, 1))
    source.reviewed = date(2027, 2, 1)
    assert len(course_reminders(catalogue, state, date(2027, 3, 3))) == 1
    for activity in catalogue.activities:
        for slot in activity.weekly:
            slot.valid_until = date(2027, 5, 1)
    assert not course_reminders(catalogue, {}, date(2027, 4, 1))
