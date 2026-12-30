# Operations

The check workflow installs locked dependencies, generates the contract, validates JSON and runs Python/frontend/browser checks. GitHub Pages source should be GitHub Actions. It deploys web/dist only from main.

The scheduled source monitor retrieves public pages with bounded timeouts, saves fingerprints in the event-data branch, and creates/comments on the rolling source review issue. Unknown, changed, failed and first-observed sources require review. The structured adapters read the public eight-day Portobello and Commonwealth Pool timetables and Baby Sensory Edinburgh term listings via a headless browser, without logging in. Only explicit eligible pool sessions are included, not lane swimming, closures, or opening hours. Courses preserve their stated dates and age bands rather than assuming every week runs. Booking counts are deliberately not collected.

Normalized successful observations are stored in `event-data:schedules.json`. The issue gives new, changed and no-longer-listed rows; failed or incomplete feeds retain the prior observation. For pool review, download that file, inspect the proposed times against the official timetable, then run:

```sh
uv run --locked mini-reekie approve-pool --source portobello-swim --state /path/to/schedules.json
```

Use `commonwealth-swim` for the other pool. This applies the explicitly approved date window, retains elapsed rows and marks missing in-window sessions cancelled. Inspect the diff, run full checks and open a catalogue PR. The site does not treat dates beyond the approved window as confirmed. Baby Sensory course changes currently require manual catalogue edits. Bookbug weekly patterns are indicative, not dated occurrences; further providers and automated review UI remain follow-ups. No candidate data automatically enters main.

For a failed source keep the prior verified catalogue, investigate closure/cancellation and do not remove data solely because a fetch failed. Follow normal PR review for approved changes. Never store raw pages or credentials.

Rollback: revert the offending squash merge via PR, run checks, and verify Pages separately from the source monitor.
