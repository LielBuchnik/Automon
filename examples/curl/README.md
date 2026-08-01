# curl examples

Send structured reports to AutoMon with plain HTTP. Requires Node/curl on the host and a reporting API key.

Never commit real keys. Use environment variables.

```bash
export AUTOMON_API_URL="http://localhost:4000"
export AUTOMON_API_KEY="am_live_..."   # shown once when minted
```

Local defaults match `.env.example` (`API_HOST_PORT=4000`).

## Success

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

## Warning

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

## Failure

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

Docs: [API — Reports](../../docs/api/reports.md), [Integrations — curl](../../docs/integrations/curl.md).
