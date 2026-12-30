# Development standards

Adapted from Trad Atlas. Work from the root; read the issue, check existing branches and continue the matching PR. Reproduce defects first. Keep changes focused and record unresolved decisions.

## Designing a command

The installable project uses Cyclopts, exposed through `mini-reekie`. Decorate the typed operation directly with `@app.command`; keep functions callable from Python, without wrappers, variadic arguments or manual parsing. Use descriptive verbs, keyword-only options, precise type hints, Google-style docstrings with Args and Returns, and documented units. Inspect generated help. Return useful values; raise on failure. Keep diagnostics on stderr and credentials out of arguments and logs.

## Code and tests

Follow Google's Python and shell style guides. Type all arguments and returns, strict TypeScript, documented public interfaces; avoid Any. Explain constraints in comments when necessary. Keep defaults centralized and pass dependencies explicitly. Pydantic owns invariants and schema generation. Use small deterministic doctests, pytest regression tests and installed CLI tests; fixture external network calls. Exercise the actual browser on desktop and mobile, including date/filter correctness, local storage, opt-in location, keyboard and source links. Do not silently turn an unknown into a factual claim.

Use locked uv and npm dependencies, Ruff annotations and Google docstrings, format checks, ty, strict TypeScript, ESLint, Prettier, Vitest and Playwright. Keep dependency changes explicit.

## Automation and review

Pin external GitHub Actions to reviewed SHAs with version comments. Use explicit Bash, restricted permissions, bounded network requests and local setup actions. Production deployment must not run on pull requests. Verify results against the actual head SHA. Report failed or untested paths. One issue/PR per focused change; squash using the PR description, with a separate closing line for every completed issue. Never push directly to main.
