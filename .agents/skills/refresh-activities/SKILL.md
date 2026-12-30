---
name: refresh-activities
description: Monitor timetable and festival changes.
---

## Inputs

Issue or task, relevant record IDs, source evidence and acceptance criteria.

## Steps

Run source monitor to a temporary state and summary; inspect changes and failures. Use official venue schedules, explicit age and event-level dates; never equate festival span and performance. Check bookings and term boundaries. Hold conflicts and unknowns; retain elapsed records. Never publish raw responses. For structured public timetable sources, see docs/operations.md and compare the latest event-data:schedules.json with approved catalogue dates. Only invoke approve-pool on an explicitly reviewed source window; inspect the canonical diff and follow the normal PR workflow. Never promote a failed scrape or infer dates outside coverage.

## Validation

Run relevant checks from the root and report failures or untested paths.

## Human review

Escalate uncertainties; preserve review requirements in AGENTS.md.
