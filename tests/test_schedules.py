"""Regression tests for timetable observations and conservative review."""

import json
from datetime import date
from pathlib import Path

import pytest

from mini_reekie.schedules import (
    CourseRow,
    PoolDay,
    PoolRow,
    parse_courses,
    parse_pool,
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
