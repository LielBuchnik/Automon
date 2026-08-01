# AutoMon

Open-source automation monitoring and reliability platform.

AutoMon receives structured execution reports, tracks automation health, detects missing runs, and alerts owners — regardless of where the automation runs.

## Phase 1 status

Foundation only:

- pnpm + Turborepo monorepo
- Next.js web app with Better Auth (email/password)
- Fastify API with `/health` and `/ready`
- Worker skeleton
- PostgreSQL + Redis via Docker Compose
- Drizzle schema/migrations for auth + organizations/memberships
- Explicit development demo seed (never auto-runs in production)

## Quick start (Docker)

Requires Docker Desktop running.

Host ports are configurable (defaults below). Change them in `.env` if occupied:

```text
WEB_PORT=3000
API_HOST_PORT=4000
POSTGRES_HOST_PORT=5433
REDIS_HOST_PORT=6379
```

```bash
cp .env.example .env
docker compose down -v
docker compose up --build
```

- Web: http://localhost:${WEB_PORT}
- API health: http://localhost:${API_HOST_PORT}/health
- API ready: http://localhost:${API_HOST_PORT}/ready

See [docs/deployment/docker-networking.md](docs/deployment/docker-networking.md) for host vs Docker-internal URLs.

### Local-only demo credentials

**Development only.** Never use these in production. Seed runs only through the Compose `seed` service or `pnpm db:seed` (blocked when `NODE_ENV=production`).

| Email                  | Password      | Role   |
| ---------------------- | ------------- | ------ |
| `admin@automon.local`  | `password123` | admin  |
| `member@automon.local` | `password123` | member |
| `viewer@automon.local` | `password123` | viewer |

## Local contributor development

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:generate
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Auth enforcement

Protected pages and API routes validate the Better Auth session server-side and resolve organization membership from PostgreSQL. Cookie-presence middleware is only an early redirect optimization. Details: [docs/architecture/auth-initialization.md](docs/architecture/auth-initialization.md).

## Workspace layout

```text
apps/web      Next.js dashboard
apps/api      Fastify API
apps/worker   Background worker skeleton
packages/     Shared config, logger, database, auth
```

## Scripts

| Command             | Purpose                                    |
| ------------------- | ------------------------------------------ |
| `pnpm dev`          | Run web, api, worker, and package watchers |
| `pnpm build`        | Build all packages/apps                    |
| `pnpm lint`         | ESLint                                     |
| `pnpm typecheck`    | TypeScript checks                          |
| `pnpm format:check` | Prettier check                             |
| `pnpm test`         | Unit tests                                 |
| `pnpm db:migrate`   | Apply Drizzle migrations                   |
| `pnpm db:seed`      | Explicit demo seed (non-production only)   |

## License

Apache License 2.0
