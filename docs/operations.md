# Operations

Pull requests and manual runs install locked dependencies, generate the contract, validate JSON and run Python, frontend and browser checks. GitHub Pages source should be GitHub Actions. It deploys web/dist only from main.

## Merging to main

The [active branch ruleset](https://github.com/JamesOwers/mini-reekie/settings/rules/30936992) requires a pull request and the GitHub Actions `checks` job. Keep the branch up to date with main. This can require another CI run after a competing merge, but tests the combination that will land. If the job is renamed, update the rule as part of the migration. Pages deployment runs after merging and is excluded from the gate.

Use squash merge once the required check passes. No separate approving review is required by GitHub. Catalogue review requirements still apply. The bypass list is empty, and force pushes and deletion of the default branch are blocked.

On ordinary protected pushes to main, the workflow skips repeated checks, Chromium setup and tests. It still installs locked dependencies and builds the merged commit from scratch. Only a successful main build can supply the Pages artifact. Forced or unprotected pushes run full checks.

This optimisation depends on the strict PR rules above. GitHub’s protection flag alone cannot tell which rules apply. Restore full checks on push before relaxing those rules or adding a bypass. To retest and redeploy main, manually run Check and deploy Mini Reekie on main.

## Source monitoring

The scheduled source monitor retrieves public pages with bounded timeouts, saves fingerprints in the event-data branch, and creates/comments on the rolling source review issue. Unknown, changed, failed and first-observed sources require review. The structured adapters read the public eight-day Portobello and Commonwealth Pool timetables and Baby Sensory Edinburgh term listings via a headless browser, without logging in. Only explicit eligible pool sessions are included, not lane swimming, closures, or opening hours. Courses preserve their stated dates and age bands rather than assuming every week runs. Booking counts are deliberately not collected.

Normalized successful observations are stored in `event-data:schedules.json`. The issue gives new, changed and no-longer-listed rows; failed or incomplete feeds retain the prior observation. For pool review, download that file, inspect the proposed times against the official timetable, then run:

```sh
uv run --locked mini-reekie approve-pool --source portobello-swim --state /path/to/schedules.json
```

Use `commonwealth-swim` for the other pool. This applies the explicitly approved date window, retains elapsed rows and marks missing in-window sessions cancelled. Inspect the diff, run full checks and open a catalogue PR. The site does not treat dates beyond the approved window as confirmed. Baby Sensory course changes currently require manual catalogue edits. Bookbug weekly patterns are indicative, not dated occurrences; further providers and automated review UI remain follow-ups. No candidate data automatically enters main.

For a failed source keep the prior verified catalogue, investigate closure/cancellation and do not remove data solely because a fetch failed. Follow normal PR review for approved changes. Never store raw pages or credentials.

Rollback: revert the offending squash merge via PR, run checks, and verify Pages separately from the source monitor.
