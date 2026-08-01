# GitHub Actions integration

Report workflow run results from a job step.

## Secrets

Repository or environment secrets:

| Name              | Value                                                |
| ----------------- | ---------------------------------------------------- |
| `AUTOMON_API_URL` | API origin (no path), e.g. `https://api.example.com` |
| `AUTOMON_API_KEY` | `am_live_…`                                          |

## Pattern

- Use `curl` or `@automon/node` in a step after your work completes.
- Map job outcome to `success` / `warning` / `failure`.
- Set `externalRunId` to something unique per attempt, e.g. `${{ github.run_id }}-${{ github.run_attempt }}`.
- Include `source` / `git` fields when useful for ops UI context.

Example workflow: [examples/github-actions/report.yml](../../examples/github-actions/report.yml).
