"""Regression tests for timetable observations and conservative review."""

import json
from datetime import date
from pathlib import Path

import pytest

from mini_reekie.catalogue import load_catalogue
from mini_reekie.schedules import (
    CourseRow,
    PoolDay,
    PoolRow,
    approve_pool_schedule,
    parse_courses,
    parse_pool,
    pool_review,
    read_pool,
    review_observations,
)


def pool_days() -> list[PoolDay]:
    """Provide a year-boundary fixture with closure and exact sessions."""
    dates = ["30", "31", "1", "2", "3", "4", "5", "6"]
    result = [
        PoolDay(day=day, month="dec" if i < 2 else "jan", rows=[]) for i, day in enumerate(dates)
    ]
    result[0].rows = [PoolRow(title="Pool Closed", location="Main Pool", time="06:00 - 21:00")]
    result[4].rows = [
        PoolRow(title="Casual Swimming", location="Small Pool", time="09:00 - 09:45"),
        PoolRow(
            title="Family Fun Swim Sun 14:00", location="Small Pool - Area 1", time="14:00 - 14:54"
        ),
        PoolRow(title="Lane Swimming", location="Main Pool", time="13:00 - 14:00"),
    ]
    return result


def test_pool_holiday_and_duplicate() -> None:
    """Never turn closure, lane swimming or duplicated rows into sessions."""
    days = pool_days()
    days[4].rows.append(days[4].rows[0])
    result = parse_pool("portobello-swim", date(2026, 12, 30), days)
    assert result.valid_until == date(2027, 1, 6)
    assert len(result.activities["portobello-swim"]) == 1
    assert len(result.activities["family-swim"]) == 1
    assert result.activities["family-swim"][0].start.isoformat() == "2027-01-03T14:00:00+00:00"


def test_pool_rejects_incomplete_dates() -> None:
    """A partially loaded page must not replace a verified observation."""
    with pytest.raises(ValueError, match="Incomplete"):
        parse_pool("portobello-swim", date(2026, 12, 30), pool_days()[:-1])


def test_term_bounds() -> None:
    """Retain the term and age interval, not invented weekly occurrences."""
    result = parse_courses(
        [
            CourseRow(
                venue="Ocean Terminal\nOcean Drive, Edinburgh, EH6 6JJ",
                term="Monday 11 Jan 2027 - 29 Mar 27",
                time="11:15 - 12:15",
                age="6 to 13 months",
                booking="waitlist",
            )
        ]
    )
    assert result[0].valid_until == date(2027, 3, 29)
    assert result[0].booking == "waitlist"
    assert result[0].min_age_months == 6


def test_failure_preserves_last_good_state(tmp_path: Path) -> None:
    """A failed scrape retains prior evidence rather than declaring cancellation."""
    input_path = tmp_path / "input.json"
    state_path = tmp_path / "state.json"
    summary_path = tmp_path / "review.md"
    state_path.write_text(json.dumps({"portobello-swim": {"retained": True}}))
    input_path.write_text(
        json.dumps({"observed": "2026-12-30", "sources": {"portobello-swim": {"error": "failed"}}})
    )
    review_observations(input_path, state_path, summary_path)
    assert json.loads(state_path.read_text())["portobello-swim"] == {"retained": True}
    assert "Timetable failed" in summary_path.read_text()
    with pytest.raises(ValueError, match="failed"):
        read_pool("portobello-swim", state_path)
    assert "Missing ·" not in summary_path.read_text()


def test_pool_review_and_approval(tmp_path: Path) -> None:
    """Compare with published rows even when the prior scrape already saw the changes."""
    source = "portobello-swim"
    today = date(2026, 12, 30)
    original = parse_pool(source, today, pool_days())
    path = tmp_path / "catalogue.json"
    raw = json.loads(Path("data/catalogue.json").read_text())
    for item in raw["activities"]:
        if item["id"] in original.activities:
            item["occurrences"] = [
                row.model_dump(mode="json") for row in original.activities[item["id"]]
            ]
            item["schedule_coverage"] = {
                "source": source,
                "valid_from": "2026-12-30",
                "valid_until": "2027-01-06",
            }
    path.write_text(json.dumps(raw))
    catalogue = load_catalogue(path)
    assert not pool_review(catalogue, source, original, today)
    assert "within 3 days" in pool_review(catalogue, source, original, date(2027, 1, 3))
    assert "expired" in pool_review(catalogue, source, None, date(2027, 1, 7))

    days = pool_days()
    days[4].rows[0].time = "09:00 - 09:30"
    days[4].rows.pop(1)
    days[5].rows = [days[4].rows[0]]
    proposed = parse_pool(source, today, days)
    state = tmp_path / "state.json"
    state.write_text(json.dumps({source: proposed.model_dump(mode="json")}))
    report = pool_review(catalogue, source, read_pool(source, state), today)
    assert "Changed ·" in report and "09:45" in report and "09:30" in report
    assert "New ·" in report and "Missing ·" in report and "verify before cancelling" in report
    assert "edinburghleisure.co.uk" in report
    assert load_catalogue(path) == catalogue
    with pytest.raises(ValueError, match="expired"):
        approve_pool_schedule(source, state, path, today=date(2027, 1, 7))
    approve_pool_schedule(source, state, path, today=today)
    updated = load_catalogue(path)
    assert not pool_review(updated, source, proposed, today)
    family = next(a for a in updated.activities if a.id == "family-swim")
    assert family.occurrences[0].cancelled
    approve_pool_schedule(source, state, path, today=today)
    assert load_catalogue(path) == updated


def test_pool_digest(tmp_path: Path) -> None:
    """A repeated scrape produces one pool alert, including during a partial failure."""
    source = "portobello-swim"
    rows = [day.model_dump() for day in pool_days()]
    path = tmp_path / "input.json"
    state = tmp_path / "state.json"
    summary = tmp_path / "summary.md"
    path.write_text(json.dumps({"observed": "2026-12-30", "sources": {source: {"rows": rows}}}))
    review_observations(path, state, summary)
    assert "Portobello Swim Centre" in summary.read_text()
    assert "Royal Commonwealth Pool" in summary.read_text()
    read_pool(source, state)
    with pytest.raises(ValueError, match="failed"):
        read_pool("commonwealth-swim", state)
    summary.write_text("")
    review_observations(path, state, summary)
    assert "Portobello Swim Centre" not in summary.read_text()
