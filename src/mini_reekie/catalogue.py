"""Read and generate the canonical catalogue."""

import json
from pathlib import Path

from mini_reekie.models import Catalogue


def load_catalogue(path: Path = Path("data/catalogue.json")) -> Catalogue:
    """Load a catalogue and validate references and field types.

    Args:
        path: Canonical JSON file.

    Returns:
        Validated catalogue.
    """
    return Catalogue.model_validate_json(path.read_text())


def generate(root: Path = Path(".")) -> None:
    """Generate the JSON schema and normalized browser data.

    Args:
        root: Repository root.
    """
    catalogue = load_catalogue(root / "data/catalogue.json")
    schema = root / "data/schemas/catalogue.json"
    schema.parent.mkdir(parents=True, exist_ok=True)
    schema.write_text(json.dumps(Catalogue.model_json_schema(), indent=2) + "\n")
    generated = root / "web/src/generated"
    generated.mkdir(parents=True, exist_ok=True)
    (generated / "data.json").write_text(catalogue.model_dump_json(indent=2) + "\n")
