# Docker networking and ports

## Host vs Docker-internal URLs

| Audience                   | Example                                              | Notes                                |
| -------------------------- | ---------------------------------------------------- | ------------------------------------ |
| Browser / host tooling     | `http://localhost:3000`, `http://localhost:4000`     | Uses **host-published** ports        |
| Container → Postgres       | `postgresql://automon:automon@postgres:5432/automon` | Service name + **container** port    |
| Container → Redis          | `redis://redis:6379`                                 | Service name + **container** port    |
| Container → API (internal) | `http://api:4000`                                    | Service name + container listen port |

## Configurable host ports

Set these in `.env` when defaults clash with local software:

```text
WEB_PORT=3000
API_HOST_PORT=4000
POSTGRES_HOST_PORT=5433
REDIS_HOST_PORT=6379
```

Compose maps:

```text
${WEB_PORT}:3000
${API_HOST_PORT}:4000
${POSTGRES_HOST_PORT}:5432
${REDIS_HOST_PORT}:6379
```

Service-to-service traffic always uses Docker DNS names and container ports, independent of host mappings.

Browser-facing `WEB_URL`, `BETTER_AUTH_URL`, and `API_URL` should use `localhost` and the host ports above.
