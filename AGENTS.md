# Working on Mini Reekie

Read README.md for bootstrap and docs/development.md for coding, Cyclopts and testing standards. Work from the root with uv, Git and Node 24. Start with `uv run --locked just setup`; before review run `uv run --locked just check`, `uv run --locked just test` and `uv run --locked just build`.

Python in src/mini_reekie owns the contract. Edit canonical records in data/, never generated browser assets. Preserve stable IDs, explicit unknowns, original date precision, claim-level evidence and disagreements. Separate personal experience from approved facts; never invent star ratings or attribute remarks to a child. Respect opt-in location and keep private family details, raw responses and credentials out of Git.

Use the relevant .agents/skills/<name>/SKILL.md before work. Catalogue: add-activity, research-venue, refresh-activities, review-discoveries, audit-data-quality. Planning and release: create-feature-issue, validate-changes, review-pr, publish-changelog.

Agree unresolved product decisions before implementation. One focused PR per change, with verification and "Closes #number" for completed issues. Leave open unless authorised to merge; use squash with PR description. No direct pushes to main.
