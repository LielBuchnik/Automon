# curl integration

Send reports with plain HTTP. Requires an automation API key and the API base URL.

```bash
export AUTOMON_API_URL="http://localhost:4000"
export AUTOMON_API_KEY="am_live_..."   # from Settings → API keys (shown once)
```

Minimal success report:

```bash
curl -sS -X POST "${AUTOMON_API_URL}/api/v1/reports" \
  -H "Authorization: Bearer ${AUTOMON_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"status":"success","message":"Job completed","externalRunId":"job-1"}'
```

Full examples (success / warning / failure): [examples/curl/README.md](../../examples/curl/README.md).

Contract details: [API — Reports](../api/reports.md).
