"""Canonical public catalogue contract and cross-record validation."""

import re
from datetime import date, datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, model_validator

Category = Literal[
    "active", "culture", "nature", "creative", "music", "science", "social", "swimming", "sensory"
]
VisitStatus = Literal["visited", "not-yet-visited", "partly-visited", "unknown"]
Booking = Literal["drop-in", "session", "term", "unknown"]


class Record(BaseModel):
    """Reject unrecognised fields in curated data."""

    model_config = ConfigDict(extra="forbid")


class Source(Record):
    """A recurring official or primary source to monitor."""

    id: str
    url: HttpUrl
    reviewed: date
    evidence: str
    monitor: bool = True


Weekday = Literal["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


class OpeningRule(Record):
    """Local hours for selected weekdays. Dated rules override regular hours."""

    source: str
    days: list[Weekday]
    status: Literal["open", "closed", "appointment", "unknown"]
    intervals: list[str] = Field(default_factory=list)
    valid_from: date | None = None
    valid_until: date | None = None

    @model_validator(mode="after")
    def validate_rule(self) -> "OpeningRule":
        """Reject ambiguous dates, invalid clock times and overlapping intervals."""
        if not self.days or len(set(self.days)) != len(self.days):
            raise ValueError("Specify at least one weekday without duplicates")
        if (self.valid_from is None) != (self.valid_until is None) or (
            self.valid_from and self.valid_until and self.valid_from > self.valid_until
        ):
            raise ValueError("Invalid opening dates")
        if bool(self.intervals) != (self.status == "open"):
            raise ValueError("Only open days require time intervals")
        previous = "00:00"
        for interval in self.intervals:
            if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d-(?:[01]\d|2[0-3]):[0-5]\d", interval):
                raise ValueError("Use HH:MM-HH:MM for opening hours")
            start, end = interval.split("-")
            if start < previous or start >= end:
                raise ValueError("Invalid or overlapping opening intervals")
            previous = end
        return self


class WithHours(Record):
    """Optional venue or activity hours, separate from booked sessions."""

    sources: list[str]
    opening_hours: list[OpeningRule] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_hours(self) -> "WithHours":
        """Require local evidence and one applicable rule per weekday at each level."""
        for index, rule in enumerate(self.opening_hours):
            if rule.source not in self.sources:
                raise ValueError("Missing opening hours source")
            for other in self.opening_hours[:index]:
                if not set(rule.days).intersection(other.days):
                    continue
                if rule.valid_from is None and other.valid_from is None:
                    raise ValueError("Duplicate regular opening hours")
                if (
                    rule.valid_from
                    and other.valid_from
                    and rule.valid_until
                    and other.valid_until
                    and rule.valid_from <= other.valid_until
                    and other.valid_from <= rule.valid_until
                ):
                    raise ValueError("Overlapping opening exceptions")
        return self


class Venue(WithHours):
    """A physical location, with unknown coordinates kept explicit."""

    id: str
    name: str
    area: str
    address: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


class Review(Record):
    """A personal rating, never inferred from general sentiment."""

    stars: int | None = Field(default=None, ge=1, le=5)
    comment: str | None = None


class WeeklySlot(Record):
    """A weekly local-time slot with an optional class level and published date bounds."""

    weekday: int = Field(ge=0, le=6)
    label: str | None = Field(default=None, min_length=1)
    start: time
    end: time | None = None
    valid_from: date | None = None
    valid_until: date | None = None
    source: str


class Occurrence(Record):
    """A dated session, retained even after it has elapsed."""

    id: str
    start: datetime
    end: datetime | None = None
    source: str
    cancelled: bool = False
    location: str | None = None
    festival_edition_id: str | None = None


class ScheduleCoverage(Record):
    """Dates for which an approved timetable explicitly covers the activity."""

    valid_from: date
    valid_until: date
    source: str

    @model_validator(mode="after")
    def validate_dates(self) -> "ScheduleCoverage":
        """Reject inverted coverage intervals."""
        if self.valid_from > self.valid_until:
            raise ValueError("Schedule coverage inverted")
        return self


class FestivalEdition(Record):
    """An edition of a festival, not a single event."""

    id: str
    festival_id: str
    name: str
    start: date
    end: date
    sources: list[str]


class AgeRange(Record):
    """Inclusive ages in completed months. Omit a bound for an open end."""

    min_months: int | None = Field(default=None, ge=0)
    max_months: int | None = Field(default=None, ge=0)

    @model_validator(mode="after")
    def validate_bounds(self) -> "AgeRange":
        """Require at least one bound and a non-empty range."""
        if self.min_months is None and self.max_months is None:
            raise ValueError("Omit unknown age ranges")
        if self.max_months is not None and self.max_months < (self.min_months or 0):
            raise ValueError("Age interval inverted")
        return self


class ProviderAge(AgeRange):
    """Age claim backed by a listed provider source."""

    source: str


class PracticalAge(AgeRange):
    """First-hand guidance from the Mini Reekie curator."""

    recorded: date
    note: str = Field(min_length=1)


class Group(Record):
    """A shared identity across venues, independent of the physical listings."""

    id: str = Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")
    name: str = Field(min_length=1)
    kind: Literal["provider", "programme", "festival"]


class Activity(WithHours):
    """An activity or standing attraction with claim-level sources."""

    id: str
    name: str
    venue_id: str | None = None
    provider_id: str | None = None
    programme_id: str | None = None
    category: Category
    energy: Literal["high", "moderate", "calm", "unknown"] = "unknown"
    setting: Literal["indoor", "outdoor", "mixed", "unknown"] = "unknown"
    kind: Literal["place", "recurring", "event", "course"]
    booking: Booking = "unknown"
    min_age_months: int | None = Field(default=None, ge=0)
    max_age_months: int | None = Field(default=None, ge=0)
    hours_label: str | None = None
    practical_age: PracticalAge | None = None
    provider_age: ProviderAge | None = None
    admission_age: ProviderAge | None = None
    price_from_gbp: float | None = Field(default=None, ge=0)
    visit_status: VisitStatus
    review: Review | None = None
    description: str
    weekly: list[WeeklySlot] = Field(default_factory=list)
    occurrences: list[Occurrence] = Field(default_factory=list)
    schedule_coverage: ScheduleCoverage | None = None
    status: Literal["active", "temporarily-closed", "unknown"] = "active"
    status_note: str | None = None

    @model_validator(mode="after")
    def validate_age(self) -> "Activity":
        """Reject inverted age bands and reviews of unvisited activities."""
        if (
            self.min_age_months is not None
            and self.max_age_months is not None
            and self.min_age_months > self.max_age_months
        ):
            raise ValueError("Age interval inverted")
        for claim in (self.provider_age, self.admission_age):
            if claim and claim.source not in self.sources:
                raise ValueError("Missing provider age source")
        if self.practical_age and self.visit_status not in ("visited", "partly-visited"):
            raise ValueError("Practical ages require first-hand experience")
        if self.review and self.visit_status not in ("visited", "partly-visited"):
            raise ValueError("Only experienced activities can have a personal review")
        return self


class Catalogue(Record):
    """Single validated data contract for the website."""

    sources: list[Source]
    venues: list[Venue]
    activities: list[Activity]
    groups: list[Group] = Field(default_factory=list)
    festival_editions: list[FestivalEdition] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_references(self) -> "Catalogue":
        """Protect identifiers, evidence references and temporal relationships."""
        for records in (
            self.sources,
            self.venues,
            self.activities,
            self.groups,
            self.festival_editions,
        ):
            if len({record.id for record in records}) != len(records):
                raise ValueError("Duplicate stable ID")
        source_ids = {source.id for source in self.sources}
        venue_ids = {venue.id for venue in self.venues}
        edition_ids = {edition.id for edition in self.festival_editions}
        for record in [*self.venues, *self.activities, *self.festival_editions]:
            if not record.sources or not set(record.sources) <= source_ids:
                raise ValueError(f"Missing source for {record.id}")
        for venue in self.venues:
            if (venue.latitude is None) != (venue.longitude is None):
                raise ValueError(f"Incomplete coordinates for {venue.id}")
        kinds = {group.id: group.kind for group in self.groups}
        for edition in self.festival_editions:
            if kinds.get(edition.festival_id) != "festival":
                raise ValueError(f"Unknown festival for {edition.id}")
        for activity in self.activities:
            if activity.provider_id is not None and kinds.get(activity.provider_id) != "provider":
                raise ValueError(f"Unknown provider for {activity.id}")
            if activity.programme_id is not None and kinds.get(activity.programme_id) not in (
                "programme",
                "festival",
            ):
                raise ValueError(f"Unknown programme for {activity.id}")
            if activity.venue_id is not None and activity.venue_id not in venue_ids:
                raise ValueError(f"Unknown venue for {activity.id}")
            if (
                activity.schedule_coverage
                and activity.schedule_coverage.source not in activity.sources
            ):
                raise ValueError(f"Missing coverage source for {activity.id}")
            if len({event.id for event in activity.occurrences}) != len(activity.occurrences):
                raise ValueError(f"Duplicate occurrence for {activity.id}")
            for slot in activity.weekly:
                if slot.source not in source_ids or (
                    slot.valid_from and slot.valid_until and slot.valid_from > slot.valid_until
                ):
                    raise ValueError(f"Invalid recurring slot for {activity.id}")
            for event in activity.occurrences:
                if event.source not in source_ids or (
                    event.festival_edition_id and event.festival_edition_id not in edition_ids
                ):
                    raise ValueError(f"Invalid occurrence for {activity.id}")
                if event.start.tzinfo is None or (event.end and event.end.tzinfo is None):
                    raise ValueError("Occurrences must include a timezone")
                if event.end and event.end < event.start:
                    raise ValueError("Occurrence end before start")
        return self
