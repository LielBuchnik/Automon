# Architecture overview

AutoMon is a **modular monolith**: one product, three deployable processes, shared domain packages, and a single PostgreSQL database as the system of record.

Phases 1–6 ship the foundation through signed webhooks and admin surfaces. This document describes that shipped shape.

## Processes

| Process    | Package                           | Role                                                                                        |
| ---------- | --------------------------------- | ------------------------------------------------------------------------------------------- |
| **Web**    | `apps/web` (`@automon/web`)       | Next.js dashboard, Better Auth session routes, org-scoped UI and BFF APIs                   |
| **API**    | `apps/api` (`@automon/api`)       | Fastify HTTP API — report ingest (`POST /api/v1/reports`), automations, incidents, API keys |
| **Worker** | `apps/worker` (`@automon/worker`) | BullMQ consumers — monitoring evaluation, outbox dispatch, webhook delivery, retention      |

Shared packages include `@automon/config`, `@automon/database`, `@automon/domain`, `@automon/contracts`, `@automon/auth`, `@automon/logger`, and the client SDK `@automon/node` (`packages/sdk-node`).

Default local ports: web **3000**, API **4000**. See [Docker networking](../deployment/docker-networking.md).

## Data plane

- **PostgreSQL** — source of truth for orgs, memberships, automations, runs, incidents, outbox, notification channels/rules/deliveries, audit, and auth tables.
- **Redis + BullMQ** — job queues for evaluator ticks, outbox publish, notification delivery, and retention. Queue state is not authoritative; workers re-read Postgres.

## Auth split

- **Browser / dashboard** — Better Auth email/password sessions. Every protected server path validates the session server-side (see [Auth initialization](./auth-initialization.md)).
- **Machine reporting** — Bearer API keys (`am_live_…`) on `POST /api/v1/reports`. Keys are org- and automation-environment scoped; admins mint/rotate/revoke them.

## High-level flow

```mermaid
flowchart LR
  subgraph clients [Clients]
    Browser[Browser / dashboard]
    Job[CI / cron / K8s job]
  end

  subgraph processes [Processes]
    Web[Web Next.js]
    API[API Fastify]
    Worker[Worker BullMQ]
  end

  subgraph data [Data]
    PG[(PostgreSQL)]
    Redis[(Redis)]
  end

  Browser -->|Better Auth session| Web
  Web --> PG
  Job -->|Bearer API key| API
  API --> PG
  API -->|enqueue jobs| Redis
  Worker --> Redis
  Worker --> PG
  Worker -->|signed webhooks| Ext[External receivers]
```

## Related docs

- [Database](./database.md)
- [Report ingestion](./report-ingestion.md)
- [Monitoring engine](./monitoring-engine.md)
- [Outbox and delivery](./outbox-and-delivery.md)
- [Webhooks](../webhooks.md)
- [Deployment](../deployment/docker.md)
