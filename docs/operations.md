# Operations

The check workflow installs locked dependencies, generates the contract, validates JSON and runs Python/frontend/browser checks. GitHub Pages source should be GitHub Actions. It deploys web/dist only from main.

The scheduled source monitor retrieves public pages with bounded timeouts, saves fingerprints in the event-data branch, and creates/comments on the rolling source review issue. Unknown, changed, failed and first-observed sources require review. It does not parse all swimming calendars, discover unknown URLs or automatically publish dates yet. Follow the refresh and review skills.

For a failed source keep the prior verified catalogue, investigate closure/cancellation and do not remove data solely because a fetch failed. Follow normal PR review for approved changes. Never store raw pages or credentials.

Rollback: revert the offending squash merge via PR, run checks, and verify Pages separately from the source monitor.
