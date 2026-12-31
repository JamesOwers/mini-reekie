"""Installable Cyclopts command line."""

from datetime import datetime
from pathlib import Path

from cyclopts import App

from mini_reekie.catalogue import generate as generate_catalogue
from mini_reekie.catalogue import load_catalogue
from mini_reekie.schedules import (
    LONDON,
    approve_pool_schedule,
    pool_review,
    read_pool,
    review_observations,
)
from mini_reekie.watch import refresh_sources

app = App(name="mini-reekie")


@app.command
def validate() -> str:
    """Validate the canonical activity catalogue."""
    catalogue = load_catalogue()
    return f"{len(catalogue.activities)} activities; {len(catalogue.venues)} venues; {len(catalogue.sources)} sources"


@app.command
def generate() -> None:
    """Generate the schema and browser data."""
    generate_catalogue()


@app.command
def refresh(*, state: Path, summary: Path) -> None:
    """Monitor official sources and write a human-review report.

    Args:
        state: Private monitoring state JSON (fingerprints only).
        summary: Markdown report listing changes and errors.
    """
    changes = refresh_sources(load_catalogue(), state)
    summary.write_text("\n".join(changes) + "\n" if changes else "")


@app.command
def review_schedules(*, observations: Path, state: Path, summary: Path) -> None:
    """Validate public schedule observations and queue proposed changes."""
    review_observations(observations, state, summary)


@app.command(name="pool-review")
def pool_review_command(
    *, source: str, state: Path, catalogue: Path = Path("data/catalogue.json")
) -> str:
    """Preview one pool against the published catalogue without writing changes."""
    schedule = read_pool(source, state)
    today = datetime.now(LONDON).date()
    if schedule.valid_until < today:
        raise ValueError("Observation expired")
    report = pool_review(load_catalogue(catalogue), source, schedule, today)
    return report or f"No changes for {source} through {schedule.valid_until}."


@app.command
def approve_pool(
    *, source: str, state: Path, catalogue: Path = Path("data/catalogue.json")
) -> None:
    """Apply one explicitly reviewed swimming timetable to the curated catalogue."""
    approve_pool_schedule(source, state, catalogue)


if __name__ == "__main__":
    app()
