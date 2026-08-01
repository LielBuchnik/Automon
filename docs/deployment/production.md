# Production deployment

Guidance for running AutoMon outside local Compose. License: Apache-2.0.

## Processes

Deploy three long-running processes plus Postgres and Redis:

| Process | Image target / package | Notes                                                    |
| ------- | ---------------------- | -------------------------------------------------------- |
| API     | Dockerfile `api`       | Listen `API_HOST`/`API_PORT` (default `0.0.0.0:4000`)    |
| Worker  | Dockerfile `worker`    | Consumes BullMQ; needs same `DATABASE_URL` / `REDIS_URL` |
| Web     | Dockerfile `web`       | Next.js; `PORT=3000` in the sample image                 |
| Migrate | Dockerfile `migrate`   | One-shot before rolling new API/worker/web               |

Apply migrations **before** starting new application revisions. Do not run demo seed in production (`assertDemoSeedAllowed` / `NODE_ENV=production` refuse it).

## Secrets

Generate unique values (never reuse `.env.example` defaults):

- `BETTER_AUTH_SECRET` (≥32 chars)
- `API_KEY_PEPPER` (≥32 chars)
- `NOTIFICATION_ENCRYPTION_KEY` (32 bytes as 64 hex chars or base64)

`NODE_ENV=production` rejects known unsafe patterns (`dev-only`, `change-me`, `password123`, …) for those three. Store secrets in your platform secret manager; do not bake them into images or commit them.

## URLs and TLS

Set browser-facing origins consistently:

- `WEB_URL` / `BETTER_AUTH_URL` — public HTTPS origin of the dashboard
- `API_URL` — public HTTPS origin of the Fastify API (used in OpenAPI server URL and client links)
- Web also needs `NEXT_PUBLIC_BETTER_AUTH_URL` aligned with the auth origin (Next.js public env; not part of `@automon/config` Zod schema)

Terminate TLS at a reverse proxy or load balancer. Prefer HTTPS for webhook destinations in production (see [Webhooks](../webhooks.md)).

## Hardening checklist

- [ ] `NODE_ENV=production`
- [ ] `ENABLE_TEST_CLOCK_ENDPOINTS=false` (default)
- [ ] `ALLOW_PRIVATE_WEBHOOK_URLS=false` unless you explicitly need private receivers
- [ ] Leave `ENABLE_OPENAPI` unset (Swagger off) or set `false`; only set `true` if you intentionally expose `/documentation`
- [ ] `ALLOW_DEMO_SEED` unused; never seed demo users
- [ ] Restrict network access to Postgres/Redis to the AutoMon processes
- [ ] Rotate API keys and webhook signing secrets on a schedule; treat revoke/rotate as admin-only
- [ ] Configure retention (`RETENTION_*`) to match your data policy

Full variable reference: [Configuration](./configuration.md). Example Compose shape (placeholders only): [`docker-compose.production.example.yml`](../../docker-compose.production.example.yml).

## Health probes

- Liveness: `GET /health` on the API
- Readiness: `GET /ready` (Postgres + Redis ping)

Wire platform probes to these endpoints. Worker has no HTTP probe in the sample Compose file; monitor process restarts and queue lag separately.

## After deploy

1. Confirm `GET ${API_URL}/ready` returns `ready`.
2. Sign in as a provisioned admin (not seed credentials).
3. Create an automation, mint an API key, send a test report ([curl](../integrations/curl.md)).
4. Optionally run `node scripts/release-smoke.mjs` against a staging stack that mirrors production ports.
