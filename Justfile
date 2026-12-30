default:
    @just --list

setup:
    uv sync --locked
    npm ci --prefix web
    just generate

generate:
    uv run --locked mini-reekie generate
    npm --prefix web run generate

validate: generate
    uv run --locked mini-reekie validate
    git diff --exit-code -- data/schemas/catalogue.json

dev: generate
    npm --prefix web run dev

check: validate
    uv run --locked ruff check src tests
    uv run --locked ruff format --check src tests
    uv run --locked ty check
    npm --prefix web run typecheck
    npm --prefix web run lint
    npm --prefix web run format

test: generate
    uv run --locked pytest
    npm --prefix web test
    npm --prefix web run browser
    node web/tests/schedule-browser.mjs

build: generate
    npm --prefix web run build
