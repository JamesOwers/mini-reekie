---
name: create-feature-issue
description: Prepare an actionable feature issue.
---

## Inputs

Issue or task, relevant record IDs, source evidence and acceptance criteria.

## Steps

Search for duplicates and dependencies. Write What, Why, Approach, Decisions and Acceptance criteria with alternatives and testable mobile/desktop outcomes. Link sources and dependencies. Apply relevant labels. Obtain authorization before posting if not already requested.

## Validation

Run relevant checks from the root and report failures or untested paths.

## Human review

Escalate uncertainties; preserve review requirements in AGENTS.md.

## Issue labels

Use multiple specific labels rather than `enhancement`. Apply all relevant categories:

| Label | Purpose | Preferred colour |
| --- | --- | --- |
| feature | New website functionality | 2563eb |
| ux | Interface and usability improvements | 2563eb |
| bug | Incorrect or unexpected behaviour | cf222e |
| catalogue | Activity data additions or corrections | 238636 |
| venue | Venue-specific catalogue work | 238636 |
| event | Events, classes and recurring activities | 238636 |
| personal-review | James's ratings, reviews and visit history | bf8700 |
| data-quality | Accuracy, completeness and verification | 8250df |
| automation | Discovery, monitoring and updates | 8250df |
| infrastructure | CI, deployment and developer tooling | 8250df |
| design-discussion | Unresolved product decisions needing James's input | bf8700 |
| human-review | Changes requiring James's approval before publication | bf8700 |

Retain useful standard labels such as `documentation`. `human-review` requires approval before merging catalogue changes; `design-discussion` requires resolving outstanding decisions before implementation; `personal-review` requires collecting James's input, never inferring it. Other work may be merged autonomously only when authorised under AGENTS.md. Labels do not override catalogue review requirements; apply `human-review` whenever applicable even if absent on an existing issue.
