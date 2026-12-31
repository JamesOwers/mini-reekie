# Operations

Pull requests and manual runs install locked dependencies, generate the contract, validate JSON and run Python, frontend and browser checks. GitHub Pages source should be GitHub Actions. It deploys web/dist only from main.

## Merging to main

The [active branch ruleset](https://github.com/JamesOwers/mini-reekie/settings/rules/30936992) requires a pull request and the GitHub Actions `checks` job. Keep the branch up to date with main. This can require another CI run after a competing merge, but tests the combination that will land. If the job is renamed, update the rule as part of the migration. Pages deployment runs after merging and is excluded from the gate.

Use squash merge once the required check passes. No separate approving review is required by GitHub. Catalogue review requirements still apply. The bypass list is empty, and force pushes and deletion of the default branch are blocked.

On ordinary protected pushes to main, the workflow skips repeated checks, Chromium setup and tests. It still installs locked dependencies and builds the merged commit from scratch. Only a successful main build can supply the Pages artifact. Forced or unprotected pushes run full checks.

This optimisation depends on the strict PR rules above. GitHub’s protection flag alone cannot tell which rules apply. Restore full checks on push before relaxing those rules or adding a bypass. To retest and redeploy main, manually run Check and deploy Mini Reekie on main.

## Source monitoring

The scheduled source monitor retrieves public pages with bounded timeouts, saves fingerprints in the event-data branch, and creates/comments on the rolling source review issue. Unknown, changed, failed and first-observed sources require review. The structured adapters read the public eight-day Portobello and Commonwealth Pool timetables and Baby Sensory Edinburgh term listings via a headless browser, without logging in. Only explicit eligible pool sessions are included, not lane swimming, closures, or opening hours. Courses preserve their stated dates and age bands rather than assuming every week runs. Booking counts are deliberately not collected.

## Pool refresh

The daily job compares each valid eight-day observation with the **published** sessions and posts changes to [the review queue](https://github.com/JamesOwers/mini-reekie/issues/7). Times are local to Edinburgh. A changed finish time appears as a change. A move to another start time or pool appears as a missing slot and a new slot. Verify both against the linked timetable. An absent session is a review prompt, never proof of cancellation. Coverage warnings start three days before the last published day, even if a fetch fails. Identical pool reports are suppressed.

From an up-to-date, clean checkout, snapshot the evidence once. Choose `portobello-swim` or `commonwealth-swim`.

```sh
source_id=portobello-swim
state=$(mktemp)
git fetch origin event-data
git show FETCH_HEAD:schedules.json > "$state"
uv run --locked mini-reekie pool-review --source "$source_id" --state "$state"
```

Check [Portobello](https://www.edinburghleisure.co.uk/venues/portobello-swim-centre/?tab=pool) or [Commonwealth](https://www.edinburghleisure.co.uk/venues/royal-commonwealth-pool/?tab=pool) for the full window. If unchanged, stop. If a source failed, rerun the monitor and take a new snapshot. Only after explicit approval of the window, including every missing slot, use the **same** snapshot to prepare one focused PR.

```sh
git switch -c "refresh/$source_id-$(date +%F)"
uv run --locked mini-reekie approve-pool --source "$source_id" --state "$state"
git diff -- data/catalogue.json
uv run --locked just check && uv run --locked just test && uv run --locked just build
git add data/catalogue.json
git commit -m "Refresh $source_id timetable"
git push -u origin HEAD
gh pr create --title "Refresh $source_id timetable" --body "Reviewed $source_id window from the daily monitor. Related to #4."
```

Approval retains elapsed and out-of-window sessions and marks missing in-window sessions cancelled. Failed, expired or regressive observations cannot replace current coverage. The site does not treat later dates as confirmed.

## Other sources

Baby Sensory course changes currently require manual catalogue edits. Bookbug weekly patterns are indicative, not dated occurrences; further providers and automated review UI remain follow-ups. No candidate data automatically enters main.

For a failed source keep the prior verified catalogue, investigate closure/cancellation and do not remove data solely because a fetch failed. Follow normal PR review for approved changes. Never store raw pages or credentials.

Rollback: revert the offending squash merge via PR, run checks, and verify Pages separately from the source monitor.
