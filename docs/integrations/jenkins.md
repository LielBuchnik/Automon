# Jenkins integration

Report pipeline outcomes to AutoMon after a job finishes.

## Credentials

Store secrets in Jenkins credentials (or similarly):

- `AUTOMON_API_URL` — e.g. `https://api.example.com`
- `AUTOMON_API_KEY` — `am_live_…` with `reports:write`

Never hardcode keys in `Jenkinsfile`.

## Pattern

1. Run your automation steps.
2. On success / unstable / failure, `POST /api/v1/reports` with matching `status`.
3. Prefer a stable `externalRunId` or `idempotencyKey` (e.g. `JOB_NAME-BUILD_NUMBER`) so retries do not double-count.

Example pipeline: [examples/jenkins/Jenkinsfile](../../examples/jenkins/Jenkinsfile).

For Node agents, prefer [`@automon/node`](./node.md). For shell-only agents, use [curl](./curl.md).
