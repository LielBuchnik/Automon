# AutoMon

**AutoMon monitors the automations your scheduler cannot fully understand.**

Your scripts run anywhere. AutoMon verifies that they reported a meaningful result on time.

AutoMon is an open-source **automation reliability and monitoring platform**. It is scheduler-independent: Jenkins, GitHub Actions, cron, Kubernetes CronJobs, CI systems, and ad-hoc scripts can all report structured results. AutoMon tracks success, warning, and failure; detects silence and missing reports; opens incidents; delivers signed webhooks; and records recovery.

### AutoMon is

- an automation reliability and monitoring platform
- scheduler-independent
- suitable for Jenkins, GitHub Actions, cron, Kubernetes, scripts, and CI
- capable of receiving success, warning, and failure results
- capable of detecting silence and missing reports
- capable of tracking recovery

### AutoMon is not

- a Jenkins or Airflow replacement
- a full workflow orchestrator
- only a data-quality product
- a generic website uptime monitor

## Core workflow

```text
Register automation
→ Define expected interval and grace period
→ Run anywhere
→ Send structured result
→ Detect success, warning, failure, delay, or silence
→ Open incident
→ Deliver signed webhook
→ Detect recovery
```

## Features

- Missing-run detection with interval + grace deadlines
- Structured report payloads (metrics, errors, warnings, metadata, artifact URLs)
- Automation tags, ownership, and filtering
- Health dashboard and run inspection
- Incidents with acknowledge / resolve and recovery events
- Signed webhooks with encrypted channel configuration
- API-key scoping, rotation with overlap, and revocation
- Admin / member / viewer roles and audit logs
- Docker Compose deployment
- Official Node.js SDK (`@automon/node`)

## Screenshots

Representative UI captures (generated from the local demo seed):

| Dashboard                               | Automations                                 | Automation detail                                       |
| --------------------------------------- | ------------------------------------------- | ------------------------------------------------------- |
| ![Dashboard](docs/images/dashboard.png) | ![Automations](docs/images/automations.png) | ![Automation detail](docs/images/automation-detail.png) |

| Run detail                                | Missing / incident                            | Webhook settings                              |
| ----------------------------------------- | --------------------------------------------- | --------------------------------------------- |
| ![Run detail](docs/images/run-detail.png) | ![Incident](docs/images/incident-missing.png) | ![Webhooks](docs/images/webhook-settings.png) |

If images are missing locally, start the stack and run `node scripts/capture-screenshots.mjs`. See [docs/images/README.md](docs/images/README.md).

## Quick start (Docker)

Requires Docker Desktop (or compatible engine).

```bash
git clone https://github.com/OWNER/automon.git
cd automon
cp .env.example .env
docker compose up --build
```

Compose runs migrations and the development seed automatically, then starts API, worker, and web.

| Service       | URL                                 |
| ------------- | ----------------------------------- |
| Web           | http://localhost:3000               |
| API health    | http://localhost:4000/health        |
| API ready     | http://localhost:4000/ready         |
| OpenAPI (dev) | http://localhost:4000/documentation |

Host ports are configurable in `.env` (`WEB_PORT`, `API_HOST_PORT`, `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`). See [docs/deployment/docker-networking.md](docs/deployment/docker-networking.md) if ports conflict.

### Demo credentials (development only)

| Email                  | Password      | Role   |
| ---------------------- | ------------- | ------ |
| `admin@automon.local`  | `password123` | admin  |
| `member@automon.local` | `password123` | member |
| `viewer@automon.local` | `password123` | viewer |

**Never use these credentials in production.** Seed is blocked when `NODE_ENV=production`.

Stop / reset:

```bash
docker compose down        # stop
docker compose down -v     # stop and wipe database volume
```

## First report

1. Sign in as admin.
2. Create an automation (interval + grace).
3. Open **Integration**, generate an API key (shown once).
4. Send a report:

```bash
export AUTOMON_API_KEY='am_live_....'   # paste the key shown once
export AUTOMON_URL='http://localhost:4000'

curl -sS -X POST "$AUTOMON_URL/api/v1/reports" \
  -H "Authorization: Bearer $AUTOMON_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "status": "success",
    "message": "Validation passed",
    "externalRunId": "demo-1",
    "metrics": { "checked": 100, "failed": 0 }
  }'
```

Expected UI: automation health becomes healthy, a run appears on the automation detail page, and the dashboard reflects the new report.

Node SDK:

```bash
pnpm add @automon/node
```

```ts
import { AutoMon } from "@automon/node";

const automon = new AutoMon({
  apiKey: process.env.AUTOMON_API_KEY!,
  baseUrl: process.env.AUTOMON_URL,
});

await automon.success({
  message: "Validation passed",
  externalRunId: "demo-1",
  metrics: { checked: 100, failed: 0 },
});
```

## Local contributor development

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

## Documentation

| Topic                | Link                                                                 |
| -------------------- | -------------------------------------------------------------------- |
| Architecture         | [docs/architecture/overview.md](docs/architecture/overview.md)       |
| Report API           | [docs/api/reports.md](docs/api/reports.md)                           |
| Authentication       | [docs/api/authentication.md](docs/api/authentication.md)             |
| Webhook verification | [docs/webhooks.md](docs/webhooks.md)                                 |
| Deployment / Docker  | [docs/deployment/docker.md](docs/deployment/docker.md)               |
| Configuration        | [docs/deployment/configuration.md](docs/deployment/configuration.md) |
| Production           | [docs/deployment/production.md](docs/deployment/production.md)       |
| Security             | [docs/security.md](docs/security.md)                                 |
| Troubleshooting      | [docs/troubleshooting.md](docs/troubleshooting.md)                   |
| Contributing         | [CONTRIBUTING.md](CONTRIBUTING.md)                                   |
| Roadmap              | [ROADMAP.md](ROADMAP.md)                                             |
| Changelog            | [CHANGELOG.md](CHANGELOG.md)                                         |
| Security policy      | [SECURITY.md](SECURITY.md)                                           |

## Workspace layout

```text
apps/web           Next.js dashboard
apps/api           Fastify API (+ OpenAPI in development)
apps/worker        Evaluator, outbox, retention workers
packages/domain    Business logic
packages/database  Drizzle schema + migrations + seed
packages/sdk-node  @automon/node SDK
examples/          curl, CI, cron, Kubernetes, webhook receiver
```

## Scripts

| Command                                              | Purpose                                    |
| ---------------------------------------------------- | ------------------------------------------ |
| `pnpm dev`                                           | Run web, api, worker, and package watchers |
| `pnpm build`                                         | Build all packages/apps                    |
| `pnpm lint` / `pnpm typecheck` / `pnpm format:check` | Quality gates                              |
| `pnpm test` / `pnpm test:e2e`                        | Unit/integration and Playwright            |
| `pnpm db:migrate` / `pnpm db:seed`                   | Migrations and demo seed                   |
| `pnpm openapi:export`                                | Write `docs/api/openapi.json`              |

## License

Licensed under the [Apache License 2.0](LICENSE).

See [NOTICE](NOTICE) for attribution.
