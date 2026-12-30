---
name: review-pr
description: Review the diff for evidence, privacy, architecture and deployment.
---

## Inputs

Issue or task, relevant record IDs, source evidence and acceptance criteria.

## Steps

Check scope, canonical records, sources, date precision, stable IDs, generated assets and CI. Review browser location and third-party requests. Test from clean checkout; verify Pages after authorized deployment. Leave PR open unless explicitly authorized to merge; squash with description.

## Validation

Run relevant checks from the root and report failures or untested paths.

## Human review

Escalate uncertainties; preserve review requirements in AGENTS.md.
