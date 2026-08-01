# Database

PostgreSQL is the system of record. Schema lives in `packages/database` (Drizzle ORM). Migrations are SQL under `packages/database/drizzle/` and applied with `pnpm db:migrate` (or the Compose `migrate` service).

## Key tables

| Area               | Tables                                                                                       |
| ------------------ | -------------------------------------------------------------------------------------------- |
| Auth (Better Auth) | `user`, `session`, `account`, `verification`                                                 |
| Tenancy            | `organizations`, `organization_memberships` (`admin` \| `member` \| `viewer`)                |
| Catalog            | `environments`, `teams`, `automations`, `automation_environments`, `tags`, `automation_tags` |
| Credentials        | `api_keys`                                                                                   |
| Runs               | `runs`, `run_metrics`, `run_errors`, `run_warnings`, `run_artifacts`                         |
| Incidents          | `incidents`, `incident_events`                                                               |
| Outbox             | `outbox_events`                                                                              |
| Notifications      | `notification_channels`, `alert_rules`, `notification_deliveries`                            |
| Ops                | `maintenance_windows`, `audit_logs`                                                          |

### Notable columns / enums

- **Health** on `automation_environments`: `unknown`, `healthy`, `warning`, `failing`, `running`, `delayed`, `missing`, `stuck`, `maintenance`, `disabled`.
- **Schedule type**: `interval` \| `cron` — create/update paths use **interval** today; cron is schema-ready but deferred (see [Monitoring engine](./monitoring-engine.md)).
- **API keys**: `key_id`, `secret_hash` (HMAC with `API_KEY_PEPPER`), optional `expires_at`, `revoked_at`, `replaced_by_key_id`, `rotation_overlap_ends_at`.
- **Outbox**: unique `(organization_id, idempotency_key)`; `published_at` marks dispatch.

## Organization isolation

Nearly all domain tables carry `organization_id` → `organizations`. Domain queries bind to the authenticated actor’s organization (session membership or API key org). Unique indexes are org-scoped (for example automation slug per org, run idempotency per org + automation environment).

Never trust client-supplied `organizationId` for authorization; resolve it from the session or API key.

## Migrations and seed

1. Generate: `pnpm db:generate` (Drizzle Kit → SQL in `packages/database/drizzle/`).
2. Apply: `pnpm db:migrate` → `packages/database` migrator against `DATABASE_URL`.
3. Demo seed: `pnpm db:seed` (or Compose `seed` service) — **explicit only**. Production (`NODE_ENV=production`) refuses demo seed. Non-dev/test also requires `ALLOW_DEMO_SEED=true`.

Compose starts `migrate` then `seed` before `api` / `worker` / `web`. See [Docker](../deployment/docker.md) and [Troubleshooting](../troubleshooting.md).

### Rollback limitations

Migrations `0000`–`0005` are **forward-only**. There are no automated down migrations. Recover by restoring a Postgres backup taken before the upgrade, or by rebuilding a fresh database and replaying migrations. Never put demo/seed data into migration SQL — keep seeding in `pnpm db:seed`.
