# Cron integration

Hosted or OS cron can report after a scripted job.

## Environment

```bash
export AUTOMON_API_URL="https://api.example.com"
export AUTOMON_API_KEY="am_live_..."   # inject from a secrets manager
```

## Pattern

1. Run the job; capture exit code.
2. Call `POST /api/v1/reports` with `status` derived from the exit code.
3. Use a date-based `externalRunId` or idempotency key so a flaky cron wrapper can retry safely.

Example script: [examples/cron/report.sh](../../examples/cron/report.sh).

Schedule the wrapper after the real work (or wrap the work inside the script). Align AutoMon’s automation **interval + grace** with how often the cron fires so delayed/missing detection matches reality — see [Monitoring engine](../architecture/monitoring-engine.md).
