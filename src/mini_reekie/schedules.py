"""Validate public timetable observations and propose changes for human approval."""

import hashlib
import json
import re
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import Field, ValidationError, model_validator

from mini_reekie.catalogue import load_catalogue
from mini_reekie.models import Catalogue, Occurrence, Record, ScheduleCoverage

LONDON = ZoneInfo("Europe/London")
POOL_IDS = {
    "portobello-swim": ("portobello-swim", "family-swim"),
    "commonwealth-swim": ("commonwealth-casual-swim", "commonwealth-family-swim"),
}
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()


class PoolRow(Record):
    """A single displayed timetable row."""

    title: str
    location: str
    time: str


class PoolDay(Record):
    """A calendar day, including days with no eligible sessions."""

    day: str
    month: str
    rows: list[PoolRow]


class CourseRow(Record):
    """A public course listing, not a promise of available places."""

    venue: str
    term: str
    time: str
    age: str
    booking: Literal["check", "waitlist"]


class Course(Record):
    """Normalized term listing; exact holiday exceptions are not inferred."""

    venue: str
    address: str
    valid_from: date
    valid_until: date
    weekday: int = Field(ge=0, le=6)
    start: time
    end: time
    min_age_months: int = Field(ge=0)
    max_age_months: int = Field(ge=0)
    booking: Literal["check", "waitlist"]

    @model_validator(mode="after")
    def validate_interval(self) -> "Course":
        """Check that course bounds and age bands are coherent."""
        if (
            self.valid_from > self.valid_until
            or self.start >= self.end
            or self.min_age_months > self.max_age_months
            or self.valid_from.weekday() != self.weekday
            or self.valid_until.weekday() != self.weekday
        ):
            raise ValueError("Invalid course interval")
        return self


class PoolSchedule(Record):
    """An observed rolling window of dates and selected family-friendly sessions."""

    valid_from: date
    valid_until: date
    activities: dict[str, list[Occurrence]]


def parse_times(value: str) -> tuple[time, time]:
    """Parse a displayed pair of 24-hour clock times."""
    match = re.fullmatch(r"(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})", value.strip())
    if not match:
        raise ValueError("Unrecognized timetable time range")
    start, end = (time.fromisoformat(part) for part in match.groups())
    if start >= end:
        raise ValueError("Timetable time range is inverted")
    return start, end


def parse_pool(source: str, observed: date, days: list[PoolDay]) -> PoolSchedule:
    """Select explicit casual and family sessions; never derive from opening hours.

    Args:
        source: Configured Edinburgh Leisure source ID.
        observed: London calendar date at collection.
        days: Consecutive displayed days, starting at observed date.

    Returns:
        Candidate dated occurrences and explicit coverage interval.
    """
    casual, family = POOL_IDS[source]
    result: dict[str, list[Occurrence]] = {casual: [], family: []}
    if len(days) != 8 or not any(day.rows for day in days):
        raise ValueError("Incomplete eight-day timetable")
    seen: set[str] = set()
    for offset, day in enumerate(days):
        day_date = observed + timedelta(days=offset)
        if int(day.day) != day_date.day or day.month.lower() != MONTHS[day_date.month - 1]:
            raise ValueError("Timetable dates do not match consecutive London days")
        for row in day.rows:
            title, location = row.title.strip(), row.location.strip()
            if not title or not location:
                raise ValueError("Incomplete timetable row")
            if re.fullmatch(r"Family Fun Swim(?: [A-Za-z]{3} \d{2}:\d{2})?", title):
                activity = family
            elif (
                source == "portobello-swim"
                and title == "Casual Swimming"
                and location == "Small Pool"
            ):
                activity = casual
            elif source == "commonwealth-swim" and (
                (title == "Casual Swimming" and location == "Teaching Pool")
                or (title == "Casual Swimming 25m (1.25m deep)" and location == "Main Pool")
            ):
                activity = casual
            else:
                continue
            start, end = parse_times(row.time)
            key = f"{activity}|{day_date}|{start}|{location}"
            ident = f"{activity}-{day_date}-{hashlib.sha256(key.encode()).hexdigest()[:12]}"
            if ident in seen:
                prior = next(event for event in result[activity] if event.id == ident)
                if prior.end != datetime.combine(day_date, end, LONDON):
                    raise ValueError("Conflicting duplicate session")
                continue
            seen.add(ident)
            result[activity].append(
                Occurrence(
                    id=ident,
                    start=datetime.combine(day_date, start, LONDON),
                    end=datetime.combine(day_date, end, LONDON),
                    source=source,
                    location=location,
                )
            )
    return PoolSchedule(
        valid_from=observed,
        valid_until=observed + timedelta(days=len(days) - 1),
        activities=result,
    )


def parse_courses(rows: list[CourseRow]) -> list[Course]:
    """Parse Baby Sensory term bounds, times and ages without generating sessions."""
    if not rows:
        raise ValueError("No course rows")
    courses: dict[str, Course] = {}
    for row in rows:
        venue, separator, address = row.venue.partition("\n")
        if not separator or not address.strip():
            raise ValueError("Missing class venue address")
        match = re.fullmatch(
            r"(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+"
            r"(\d{1,2} [A-Za-z]{3} \d{4})\s*[-–]\s*(\d{1,2} [A-Za-z]{3} \d{2,4})",
            " ".join(row.term.split()),
        )
        age = re.fullmatch(r"(Birth|\d+) to (\d+) months", " ".join(row.age.split()))
        if not match or not age:
            raise ValueError("Unrecognized course date or age band")
        weekday, first, last = match.groups()
        start, end = parse_times(row.time)
        course = Course(
            venue=venue.strip(),
            address=address.strip(),
            valid_from=datetime.strptime(first, "%d %b %Y").date(),
            valid_until=datetime.strptime(
                last, "%d %b %Y" if len(last.split()[-1]) == 4 else "%d %b %y"
            ).date(),
            weekday=[
                "Monday",
                "Tuesday",
                "Wednesday",
                "Thursday",
                "Friday",
                "Saturday",
                "Sunday",
            ].index(weekday),
            start=start,
            end=end,
            min_age_months=0 if age[1] == "Birth" else int(age[1]),
            max_age_months=int(age[2]),
            booking=row.booking,
        )
        courses[course.model_dump_json()] = course
    return list(courses.values())


def checked_window(source: str, schedule: PoolSchedule) -> None:
    """Refuse incomplete, ambiguous or misattributed observation windows."""
    if set(schedule.activities) != set(POOL_IDS[source]):
        raise ValueError("Unexpected pool activity IDs")
    if schedule.valid_until != schedule.valid_from + timedelta(days=7):
        raise ValueError("Expected eight consecutive days")
    seen = set()
    for events in schedule.activities.values():
        for event in events:
            if event.id in seen:
                raise ValueError("Duplicate pool session")
            seen.add(event.id)
            if (
                event.source != source
                or event.start.tzinfo is None
                or not schedule.valid_from
                <= event.start.astimezone(LONDON).date()
                <= schedule.valid_until
                or not event.end
                or event.end.tzinfo is None
                or event.end <= event.start
                or event.cancelled
            ):
                raise ValueError("Invalid pool session")


def session_label(event: Occurrence) -> str:
    """Show the local session time and pool without opaque occurrence IDs."""
    start = event.start.astimezone(LONDON)
    end = event.end.astimezone(LONDON).strftime("%H:%M") if event.end else "?"
    return f"{start:%a %d %b %H:%M}–{end} · {event.location or 'Pool'}"


def pool_review(
    catalogue: Catalogue, source: str, schedule: PoolSchedule | None, today: date
) -> str:
    """Compare a successful observation with published sessions in the overlapping window."""
    activities = {item.id: item for item in catalogue.activities}
    url = next(item.url for item in catalogue.sources if item.id == source)
    name = "Portobello Swim Centre" if source == "portobello-swim" else "Royal Commonwealth Pool"
    lines = [f"### [{name}]({url})"]
    if schedule is None:
        lines.append("**Timetable failed.** Prior evidence retained. No removals proposed.")
    else:
        checked_window(source, schedule)
        lines.append(f"Observed {schedule.valid_from} to {schedule.valid_until} · Edinburgh time")
    actionable = schedule is None
    for ident in POOL_IDS[source]:
        activity = activities[ident]
        coverage = activity.schedule_coverage
        until = coverage.valid_until if coverage else None
        warning = ""
        if until is None or until < today:
            warning = " · **Coverage expired or missing**"
        elif until <= today + timedelta(days=3):
            warning = " · **Coverage ends within 3 days**"
        lines.append(f"\n**{activity.name}**  \nPublished through {until or 'unknown'}{warning}")
        if warning:
            actionable = True
        if schedule is None:
            continue
        old = {
            row.id: row
            for row in activity.occurrences
            if row.source == source
            and not row.cancelled
            and schedule.valid_from <= row.start.astimezone(LONDON).date() <= schedule.valid_until
        }
        new = {row.id: row for row in schedule.activities[ident]}
        changes = []
        for key, row in sorted(new.items(), key=lambda pair: pair[1].start):
            if key not in old:
                changes.append(f"- New · {session_label(row)}")
            elif old[key] != row:
                changes.append(f"- Changed · {session_label(old[key])} → {session_label(row)}")
        for key, row in old.items():
            if key not in new:
                changes.append(f"- Missing · {session_label(row)} (verify before cancelling)")
        if changes or not until or schedule.valid_until > until:
            actionable = True
        lines.extend(changes or ["- No session changes in this window."])
    if not actionable:
        return ""
    if schedule:
        lines.append(
            f"\nPreview changes with `uv run --locked mini-reekie pool-review "
            f"--source {source} --state schedules.json` before approval."
        )
    return "\n".join(lines)


def read_pool(source: str, state_path: Path) -> PoolSchedule:
    """Load only complete pool windows from a successful observation."""
    state = json.loads(state_path.read_text())
    if source not in POOL_IDS or source in state.get("failed_pools", []):
        raise ValueError("Unknown pool or latest timetable failed")
    schedule = PoolSchedule.model_validate(state[source])
    checked_window(source, schedule)
    return schedule


def review_observations(input_path: Path, state_path: Path, summary_path: Path) -> None:
    """Store validated observations separately and append actionable changes to the issue.

    Args:
        input_path: Structured public observations from the browser adapter.
        state_path: Last successful normalized observations per source.
        summary_path: Markdown review queue; append, rather than replace, existing messages.
    """
    raw = json.loads(input_path.read_text())
    observed = date.fromisoformat(raw["observed"])
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    catalogue = load_catalogue()
    failed_pools = []
    pool_messages = []
    messages = []
    for source in [*POOL_IDS, "baby-sensory"]:
        item = raw["sources"].get(source, {})
        try:
            if "rows" not in item:
                raise ValueError("No successful observation")
            if source in POOL_IDS:
                schedule = parse_pool(
                    source, observed, [PoolDay.model_validate(day) for day in item["rows"]]
                )
                latest = schedule.model_dump(mode="json")
                preview = pool_review(catalogue, source, schedule, observed)
                if preview:
                    pool_messages.append(preview)
            else:
                courses = parse_courses([CourseRow.model_validate(row) for row in item["rows"]])
                latest = [course.model_dump(mode="json") for course in courses]
                old = state.get(source, [])
                added = [course for course in latest if course not in old]
                removed = [course for course in old if course not in latest]
                if added or removed:
                    messages.append(
                        f"\n### {source}: {len(added)} new/changed, {len(removed)} no longer listed"
                    )
                    for label, rows in [("Proposed", added), ("Review removed", removed)]:
                        for course in rows:
                            messages.append(
                                f"- {label}: {course['venue']}, {course['valid_from']}–{course['valid_until']}, {course['start']}–{course['end']}, ages {course['min_age_months']}–{course['max_age_months']} months; {course['booking']}"
                            )
            state[source] = latest
        except (ValueError, ValidationError, KeyError, TypeError):
            if source in POOL_IDS:
                failed_pools.append(source)
                pool_messages.append(pool_review(catalogue, source, None, observed))
                continue
            messages.append(
                f"- **Timetable failed:** {source}; retained last successful observation. Check source manually."
            )
    state["failed_pools"] = failed_pools
    digest = hashlib.sha256("\n".join(pool_messages).encode()).hexdigest()
    if digest != state.get("pool_report_digest"):
        messages.extend(pool_messages)
    state["pool_report_digest"] = digest
    state_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = state_path.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, indent=2, sort_keys=True) + "\n")
    temporary.replace(state_path)
    if messages:
        with summary_path.open("a") as report:
            report.write(
                "\n## Structured timetable proposals\nDo not publish automatically. See [schedules.json](https://github.com/JamesOwers/mini-reekie/blob/event-data/schedules.json) and [review instructions](https://github.com/JamesOwers/mini-reekie/blob/main/docs/operations.md#pool-refresh).\n"
                + "\n".join(messages)
                + "\n"
            )


def approve_pool_schedule(
    source: str, state_path: Path, catalogue_path: Path, *, today: date | None = None
) -> None:
    """Apply a reviewed pool window; retain historical and out-of-window rows.

    Args:
        source: One configured pool source explicitly approved by the maintainer.
        state_path: Validated observation state.
        catalogue_path: Canonical catalogue to update in a review PR.
        today: Override the local review date for deterministic testing.
    """
    schedule = read_pool(source, state_path)
    if schedule.valid_until < (today or datetime.now(LONDON).date()):
        raise ValueError("Observation expired")
    raw = json.loads(catalogue_path.read_text())
    for evidence in raw["sources"]:
        if evidence["id"] == source:
            evidence["reviewed"] = schedule.valid_from.isoformat()
    activities = {activity["id"]: activity for activity in raw["activities"]}
    coverage = ScheduleCoverage(
        valid_from=schedule.valid_from, valid_until=schedule.valid_until, source=source
    )
    for ident, events in schedule.activities.items():
        activity = activities[ident]
        current = activity.get("schedule_coverage")
        if current and date.fromisoformat(current["valid_until"]) > schedule.valid_until:
            raise ValueError("Cannot shorten published coverage")
        if source not in activity["sources"]:
            raise ValueError("Pool source not linked to activity")
        merged = {
            event["id"]: Occurrence.model_validate(event)
            for event in activity.get("occurrences", [])
        }
        fresh = {event.id: event for event in events}
        for key, event in merged.items():
            local_date = event.start.astimezone(LONDON).date()
            if (
                source == event.source
                and schedule.valid_from <= local_date <= schedule.valid_until
                and key not in fresh
            ):
                # Explicit approval of the complete window supersedes absent rows.
                merged[key] = event.model_copy(update={"cancelled": True})
        merged.update(fresh)
        activity["occurrences"] = [
            event.model_dump(mode="json", exclude_none=True)
            for event in sorted(merged.values(), key=lambda event: (event.start, event.id))
        ]
        activity["schedule_coverage"] = coverage.model_dump(mode="json")
    Catalogue.model_validate(raw)
    catalogue_path.write_text(json.dumps(raw, ensure_ascii=False, indent=2) + "\n")
