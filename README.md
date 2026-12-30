# Mini Reekie

**Finding things for wee rascals to do in Edinburgh.**

A parent-curated, public-transport-first guide for ages 0–6, focused on spontaneous discovery. Personal experiences, unvisited candidates and official facts remain distinguishable. Sister project to Trad Atlas.

## Develop

Requires Python 3.13 (uv), Node 24 and Git.

```sh
uv run --locked just setup
uv run --locked just dev
uv run --locked just check
uv run --locked just test
uv run --locked just build
```

Canonical JSON lives in data/catalogue.json; Python/Pydantic validates it and generates the browser contract. The frontend is TypeScript/Vite/Leaflet and builds for GitHub Pages at /mini-reekie/. The source monitor runs daily and queues changes for human review; it does not auto-publish.

See [development standards](docs/development.md), [editorial rules](docs/maintaining.md), [operations](docs/operations.md) and [initial roadmap](docs/roadmap.md). Read AGENTS.md and the matching skills before contributing. Licence for new material is pending owner confirmation; inherited Trad Atlas configuration remains attributed.
