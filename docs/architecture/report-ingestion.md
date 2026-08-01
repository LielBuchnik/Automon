# Report ingestion

Machine clients report automation outcomes to the Fastify API:

```http
POST /api/v1/reports
Authorization: Bearer am_live_<keyId>_<secret>
Content-Type: application/json
```

Full request/response fields: [API — Reports](../api/reports.md).

## Flow

1. **Authenticate** — Parse Bearer token, verify HMAC digest with `API_KEY_PEPPER`, enforce `reports:write`, reject revoked/expired/post-overlap keys.
2. **Validate** — Zod (`createReportSchema`) plus domain limits (metrics/errors/warnings/artifacts counts, JSON depth).
3. **Transaction** — Lock the target `automation_environments` row (`FOR UPDATE`).
4. **Dedupe** — Prefer `idempotencyKey`, else `externalRunId` (unique per org + automation environment). Duplicates return **200** with `duplicate: true` without re-mutating health.
5. **Persist run** — Insert `runs` and related metrics/errors/warnings/artifacts.
6. **Effective vs historical** — If `effectiveReportAt` (`finishedAt ?? receivedAt`) is older than `lastReportAt`, store the run and emit `run.received` only (no health mutation). Otherwise apply health mapping and deadline recalculation.
7. **Outbox** — Insert outbox rows in the same transaction (`run.received`, `run.warning` / `run.failure` when applicable, health/incident/reporting events).
8. **Touch last-used** — Best-effort `touchApiKeyLastUsed` outside the transaction (throttled).

```mermaid
sequenceDiagram
  participant Client
  participant API as Fastify API
  participant PG as PostgreSQL
  participant Worker

  Client->>API: POST /api/v1/reports Bearer key
  API->>PG: Authenticate API key
  API->>PG: BEGIN; lock AE; insert run; outbox
  API-->>Client: 201 or 200 duplicate
  Worker->>PG: dispatchOutboxBatch
  Worker->>Worker: Match alerts / deliver webhooks
```

## Health mapping

| Report `status` | Automation health |
| --------------- | ----------------- |
| `success`       | `healthy`         |
| `warning`       | `warning`         |
| `failure`       | `failing`         |

Deadlines reset on effective reports (see [Monitoring engine](./monitoring-engine.md)). Recovery-from-missing emits `reporting.*` events.

## Outbox publish

Ingest only **writes** `outbox_events`. The worker’s outbox dispatcher claims unpublished rows (`FOR UPDATE SKIP LOCKED`), enqueues BullMQ jobs, and sets `published_at`. Delivery is at-least-once; consumers must be idempotent — see [Outbox and delivery](./outbox-and-delivery.md).
