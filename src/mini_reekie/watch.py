"""Bounded source monitoring; changes are never silently published."""

import hashlib
import json
import re
from datetime import date, datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

from mini_reekie.models import Catalogue


class PageText(HTMLParser):
    """Extract page text without scripts or styles."""

    def __init__(self) -> None:
        """Initialize the text collector."""
        super().__init__()
        self.hidden = 0
        self.parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        """Ignore scripts and styles."""
        if tag in ("script", "style"):
            self.hidden += 1

    def handle_endtag(self, tag: str) -> None:
        """Return to visible text after hidden elements."""
        if tag in ("script", "style") and self.hidden:
            self.hidden -= 1

    def handle_data(self, data: str) -> None:
        """Collect visible text."""
        if not self.hidden:
            self.parts.append(data)


def fingerprint(body: str) -> str:
    """Make a normalized content fingerprint without storing source text.

    Args:
        body: Public HTML.

    Returns:
        SHA-256 hex string.
    """
    parser = PageText()
    parser.feed(body)
    normalized = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    return hashlib.sha256(normalized.encode()).hexdigest()


def hours_reminders(catalogue: Catalogue, state: dict[str, str], today: date) -> list[str]:
    """Prompt once per verification for ageing hours or an ending seasonal calendar."""
    messages = []
    sources = {source.id: source for source in catalogue.sources}
    for item in [*catalogue.venues, *catalogue.activities]:
        rules = item.opening_hours
        if not rules:
            continue
        last = max((r.valid_until for r in rules if r.valid_until), default=None)
        ending = last and last <= today + timedelta(days=7) and all(r.valid_until for r in rules)
        for key in sorted({r.source for r in rules if not r.valid_until or r.valid_until >= today}):
            source = sources[key]
            if today - source.reviewed >= timedelta(days=90):
                token = f"hours-review:{key}"
                if state.get(token) != source.reviewed.isoformat():
                    messages.append(
                        f"- **Recheck hours** [{item.name}]({source.url}) · {source.reviewed}"
                    )
                    state[token] = source.reviewed.isoformat()
        if ending and last:
            token = f"hours-end:{item.id}"
            if state.get(token) != last.isoformat():
                messages.append(f"- **Hours end {last}** · {item.name}. Verify the next season.")
                state[token] = last.isoformat()
    return messages


def course_reminders(catalogue: Catalogue, state: dict[str, str], today: date) -> list[str]:
    """Prompt once per timetable near term end or monthly for open-ended courses."""
    undated = set()
    ends: dict[str, date] = {}
    for activity in catalogue.activities:
        if activity.kind != "course" or activity.status != "active":
            continue
        for slot in activity.weekly:
            if slot.valid_until is None:
                undated.add(slot.source)
            else:
                ends[slot.source] = max(ends.get(slot.source, date.min), slot.valid_until)
    messages = []
    for source in catalogue.sources:
        end = ends.get(source.id)
        token = f"course-end:{source.id}"
        if end and end <= today + timedelta(days=7) and state.get(token) != end.isoformat():
            marker = end.isoformat()
            reason = f"last listed term ends {end}, check the next timetable"
        elif source.id in undated and today - source.reviewed >= timedelta(days=30):
            token = f"course-review:{source.id}"
            marker = source.reviewed.isoformat()
            reason = f"no published end date, last reviewed {source.reviewed}"
        else:
            continue
        if state.get(token) == marker:
            continue
        messages.append(f"- **Recheck course times** [{source.id}]({source.url}) · {reason}.")
        state[token] = marker
    return messages


def refresh_sources(catalogue: Catalogue, state_path: Path) -> list[str]:
    """Check all enabled sources; preserve their last successful fingerprints.

    Args:
        catalogue: Validated public catalogue.
        state_path: JSON state file, overwritten atomically.

    Returns:
        Review messages for new or changed sources and failed fetches.
    """
    state = json.loads(state_path.read_text()) if state_path.exists() else {}
    today = datetime.now(ZoneInfo("Europe/London")).date()
    messages = hours_reminders(catalogue, state, today)
    messages.extend(course_reminders(catalogue, state, today))
    for source in catalogue.sources:
        if not source.monitor:
            continue
        url = str(source.url)
        try:
            request = Request(
                url, headers={"User-Agent": "MiniReekie/0.1 (public activity catalogue)"}
            )
            with urlopen(request, timeout=12) as response:
                payload = response.read(8_000_001)
                if len(payload) > 8_000_000:
                    raise ValueError("Page exceeds monitoring limit")
                new = fingerprint(payload.decode("utf-8", errors="replace"))
            old = state.get(source.id)
            if old != new:
                label = "First observation" if old is None else "Changed"
                messages.append(f"- **{label}:** [{source.id}]({url}) — review dates and details.")
            state[source.id] = new
        except (OSError, ValueError) as error:
            messages.append(f"- **Fetch failed:** [{source.id}]({url}) — {type(error).__name__}.")
    state_path.parent.mkdir(parents=True, exist_ok=True)
    temporary = state_path.with_suffix(".tmp")
    temporary.write_text(json.dumps(state, indent=2, sort_keys=True) + "\n")
    temporary.replace(state_path)
    return messages
