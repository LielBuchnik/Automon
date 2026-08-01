# Troubleshooting

Common local and staging failure modes. Default ports match `.env.example`: web **3000**, API **4000**, Postgres host **5433**, Redis **6379**.

## API not ready

**Symptom:** `GET http://localhost:4000/ready` returns `503` / `not_ready`.

1. Confirm Postgres and Redis are up (`docker compose ps`).
2. Check `DATABASE_URL` / `REDIS_URL` for the process:
   - Host tooling → `localhost:5433` / `localhost:6379`
   - Containers → `postgres:5432` / `redis:6379`
3. See [Docker networking](./deployment/docker-networking.md).

`GET /health` only means the process is up; it does not check dependencies.

## Invalid environment variables

**Symptom:** API/worker/web crash on boot with `Invalid environment variables:`.

- Missing required secrets (`BETTER_AUTH_SECRET`, `API_KEY_PEPPER`, `NOTIFICATION_ENCRYPTION_KEY`, URLs).
- Production rejects `dev-only` / `change-me` style defaults — generate unique values.
- Full list: [Configuration](./deployment/configuration.md).

## Report ingest `401 Invalid API key`

- Key revoked, expired, or past rotation overlap.
- Wrong environment binding (key is scoped to an automation environment).
- Typo / truncated `am_live_<32 hex>_<64 hex>` token.
- `API_KEY_PEPPER` differs from the value used when the key was minted (re-mint after pepper changes).

See [Authentication](./api/authentication.md) and [Errors](./api/errors.md).

## Report ingest `400`

Usually Zod validation: missing `status`/`message`, bad enums, oversized arrays, or `finishedAt < startedAt`. Read the `error` string in the JSON body.

## Rate limited (`429`)

Defaults: 120 requests / 60s per API key id (or IP). Back off and retry; `@automon/node` retries `429` automatically. Raise `REPORT_RATE_LIMIT_*` only if you understand the load impact.

## Dashboard login fails

- Seed not applied (`pnpm db:seed` or Compose `seed` service) — local demo only.
- `BETTER_AUTH_URL` / `WEB_URL` / `NEXT_PUBLIC_BETTER_AUTH_URL` must match the URL you open in the browser (including port).
- Wrong host port mapping (`WEB_PORT`).

## Automations stuck delayed / missing

- No recent successful report; check last run on the automation detail page.
- Interval + grace do not match the real schedule — see [Monitoring engine](./architecture/monitoring-engine.md).
- Worker not running (evaluator / outbox jobs never tick).
- Clock skew between reporters and the server.

## Webhooks not arriving

1. Channel enabled; alert rule matches the event type.
2. Delivery log under **Settings → Deliveries** (status / last error).
3. Signature / timestamp skew on the receiver ([Webhooks](./webhooks.md), [examples/webhook-receiver](../examples/webhook-receiver/README.md)).
4. Production SSRF policy blocking private URLs — set `ALLOW_PRIVATE_WEBHOOK_URLS=true` only when intentional.
5. `NOTIFICATION_FORCE_FAIL=true` left on (test helper).

## Port already in use

Change host mappings in `.env`:

```text
WEB_PORT=3000
API_HOST_PORT=4000
POSTGRES_HOST_PORT=5433
REDIS_HOST_PORT=6379
```

Keep browser `WEB_URL` / `API_URL` in sync with those ports.

## Smoke check

With Compose up:

```bash
node scripts/release-smoke.mjs
```

This prints a short checklist and probes localhost health endpoints.
