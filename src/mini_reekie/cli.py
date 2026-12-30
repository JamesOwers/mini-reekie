"""Installable Cyclopts command line."""

from pathlib import Path

from cyclopts import App

from mini_reekie.catalogue import generate as generate_catalogue
from mini_reekie.catalogue import load_catalogue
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


if __name__ == "__main__":
    app()
