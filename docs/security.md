# Security

Product security model for AutoMon 0.1.x. For vulnerability reporting, see [SECURITY.md](../SECURITY.md). License: Apache-2.0.

## Auth split

| Surface         | Mechanism                                 | Audience                    |
| --------------- | ----------------------------------------- | --------------------------- |
| Dashboard / BFF | Better Auth email/password session        | Humans                      |
| Report ingest   | Bearer API key `am_live_<keyId>_<secret>` | Machines (CI, cron, K8s, …) |

Cookie presence in middleware is **not** authorization. Every protected server page, route handler, and mutation validates the session and resolves organization membership from PostgreSQL. Details: [Auth initialization](./architecture/auth-initialization.md), [Authentication](./api/authentication.md).

Never trust client-supplied `userId`, `organizationId`, or `role`.

## Organization roles

| Capability                                                      | `admin` | `member` | `viewer` |
| --------------------------------------------------------------- | ------- | -------- | -------- |
| View dashboard, automations, runs, incidents                    | ✓       | ✓        | ✓        |
| Create automations                                              | ✓       | ✓        |          |
| Edit/delete automation (owner or admin)                         | ✓       | own only |          |
| Acknowledge incidents                                           | ✓       | ✓        |          |
| Manage API keys (create / rotate / revoke)                      | ✓       |          |          |
| Org settings, members, webhooks, alert rules, deliveries, audit | ✓       |          |          |

## Secrets handling

- **API keys** — plaintext shown once at create/rotate; stored as `HMAC-SHA256(API_KEY_PEPPER, keyId + ":" + secret)`. Never log `am_live_…` tokens.
- **Webhook signing secrets** — shown once; channel config encrypted at rest with `NOTIFICATION_ENCRYPTION_KEY` (AES-256-GCM).
- **Auth secret / peppers / encryption keys** — env-only; production rejects unsafe defaults (see [Configuration](./deployment/configuration.md)).
- **Report payloads** — ops UI redacts common secret-shaped fields; still avoid putting credentials in `payload` / `metadata`.

## Webhook SSRF controls

Outbound webhook delivery validates destination URLs. Production requires HTTPS and blocks loopback/private destinations unless `ALLOW_PRIVATE_WEBHOOK_URLS=true`. Cloud metadata and non-http(s) schemes are always rejected. See [Webhooks](./webhooks.md).

## API abuse controls

- Body size: `REPORT_MAX_BODY_BYTES` (default 1 MiB)
- Field caps: metrics / errors / warnings / artifacts / string length / JSON depth
- Rate limit on `POST /api/v1/reports`: `REPORT_RATE_LIMIT_MAX` / `REPORT_RATE_LIMIT_WINDOW_MS` (default 120 / 60s)

## Demo seed

Local Compose seed users (`admin@automon.local` / `password123`, …) exist **only** for development and CI. Production refuses demo seed. Never reuse seed credentials outside local stacks.

## Operational recommendations

- Prefer least-privilege org roles; keep admin count small.
- Rotate reporting keys when people leave or pipelines leak env vars.
- Keep `ENABLE_TEST_CLOCK_ENDPOINTS=false` in production.
- Prefer leaving OpenAPI (`/documentation`) disabled in production unless you need it (`ENABLE_OPENAPI`).

## Targeted security review (0.1.0)

Review focus areas and disposition for the open-source release:

| Area                   | Finding                                                                               |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Session validation     | Cookie presence alone is insufficient; server routes resolve membership from Postgres |
| RBAC                   | Admin/member/viewer enforced in domain services for mutations                         |
| Organization isolation | Queries scoped by `organizationId` from authenticated context                         |
| API keys               | Peppered HMAC digests; plaintext shown once; rotate/revoke supported                  |
| Secret logging         | Audit writer redacts common secret-shaped keys; ingest must not log Bearer tokens     |
| Webhook encryption     | Channel config AES-256-GCM at rest via `NOTIFICATION_ENCRYPTION_KEY`                  |
| Webhook signing        | HMAC signatures with timestamp + delivery id; verify with constant-time compare       |
| SSRF                   | Destination validation blocks private/metadata schemes in production by default       |
| JSON rendering         | Ops UI uses safe JSON rendering with redaction helpers                                |
| Body / rate limits     | Report body and field caps + Fastify rate limit on ingest                             |
| CSRF / CORS            | Same-origin web + Better Auth cookies; API CORS limited to configured web origin      |
| Secure headers         | Prefer reverse-proxy TLS termination and standard security headers in production      |
| Dev-only endpoints     | `ENABLE_TEST_CLOCK_ENDPOINTS` defaults off; must stay false in production             |
| Demo seeding           | Blocked when `NODE_ENV=production`                                                    |
| Dependencies           | Dependabot + PR dependency review + optional `pnpm audit` in CI                       |

Residual risks for operators: misconfigured public OpenAPI, allowing private webhook URLs, or shipping demo credentials. See [Production deployment](./deployment/production.md).
