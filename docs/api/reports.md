# POST /api/v1/reports

Ingest a structured automation run report. Implemented by Fastify in `apps/api`.

## Endpoint

```http
POST /api/v1/reports
Host: <API_URL host>
Authorization: Bearer <AUTOMON_API_KEY>
Content-Type: application/json
```

- **Auth:** Automation API key (`am_live_…`) with `reports:write`. See [Authentication](./authentication.md).
- **Success:** `201` for a new run, `200` when the request is an idempotent duplicate (`duplicate: true`).
- **Body limit:** `REPORT_MAX_BODY_BYTES` (default 1 MiB).
- **Rate limit:** `REPORT_RATE_LIMIT_MAX` / `REPORT_RATE_LIMIT_WINDOW_MS` (default 120 / 60s), keyed by API key id when parseable, else client IP.

## Request body

| Field                      | Required | Description                                                                                                            |
| -------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `schemaVersion`            | no       | Must be `1` when present (default `1`)                                                                                 |
| `status`                   | **yes**  | `success` \| `warning` \| `failure`                                                                                    |
| `message`                  | **yes**  | 1–4000 characters                                                                                                      |
| `externalRunId`            | no       | 1–200; used for dedupe when no idempotency key                                                                         |
| `idempotencyKey`           | no       | 1–200; preferred dedupe key                                                                                            |
| `severity`                 | no       | `low` \| `medium` \| `high` \| `critical`                                                                              |
| `summary`                  | no       | max 4000                                                                                                               |
| `startedAt` / `finishedAt` | no       | ISO-8601 datetimes; `finishedAt >= startedAt`                                                                          |
| `durationMs`               | no       | non-negative integer                                                                                                   |
| `source`                   | no       | object (`type`, `url`, `jobName`, `buildNumber`, …)                                                                    |
| `git`                      | no       | object (`repository`, `branch`, `commitSha`, …)                                                                        |
| `metrics`                  | no       | map of scalars **or** array of `{ name, numericValue?, textValue?, unit? }` (max via `REPORT_MAX_METRICS`, default 50) |
| `errors`                   | no       | array max 50 (`REPORT_MAX_ERRORS`)                                                                                     |
| `warnings`                 | no       | array max 50                                                                                                           |
| `artifacts`                | no       | array max 20 (`name`, `type`, `url`, `metadata?`)                                                                      |
| `payload` / `metadata`     | no       | JSON objects; depth ≤ `REPORT_MAX_JSON_DEPTH` (default 8)                                                              |

Error items: `code` (≤128), `message` (1–4000), optional `count`, `stackTrace` (≤16000), `details`. Warning items omit `stackTrace`.

### Health mapping

| `status`  | Automation health |
| --------- | ----------------- |
| `success` | `healthy`         |
| `warning` | `warning`         |
| `failure` | `failing`         |

## Response

```json
{
  "data": {
    "runId": "11111111-2222-4333-8444-555555555555",
    "status": "success",
    "receivedAt": "2026-08-01T12:00:00.000Z",
    "automation": "daily-validation",
    "environment": "production",
    "health": "healthy",
    "nextExpectedAt": "2026-08-01T13:00:00.000Z",
    "missingAt": "2026-08-01T13:05:00.000Z",
    "duplicate": false
  }
}
```

Errors use `{ "error": "<message>" }` except rate limits (see [Errors](./errors.md)).

## Examples

Replace placeholders with env vars. Never commit real keys.

### Success

```bash
curl -sS -X POST "${AUTOMON_API_URL}/api/v1/reports" \
  -H "Authorization: Bearer ${AUTOMON_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "success",
    "message": "Nightly sync completed",
    "externalRunId": "sync-2026-08-01",
    "metrics": { "rowsSynced": 1200 }
  }'
```

### Warning

```bash
curl -sS -X POST "${AUTOMON_API_URL}/api/v1/reports" \
  -H "Authorization: Bearer ${AUTOMON_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "warning",
    "message": "Export finished with skipped files",
    "warnings": [{ "code": "SKIPPED", "message": "1 empty file skipped" }],
    "idempotencyKey": "export-42-warning"
  }'
```

### Failure

```bash
curl -sS -X POST "${AUTOMON_API_URL}/api/v1/reports" \
  -H "Authorization: Bearer ${AUTOMON_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "failure",
    "severity": "high",
    "message": "Job crashed",
    "errors": [{
      "code": "NETWORK",
      "message": "ENOTFOUND api.example.internal"
    }]
  }'
```

More copy-paste samples: [examples/curl](../../examples/curl/README.md). Node SDK: [Integrations — Node](../integrations/node.md).
