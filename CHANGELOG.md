# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-08-01

Initial open-source release covering foundation through admin notifications (phases 1–6).

### Added

#### Phase 1 — Foundation

- pnpm + Turborepo monorepo (`apps/web`, `apps/api`, `apps/worker`, shared packages)
- Next.js web app with Better Auth (email/password)
- Fastify API with `/health` and `/ready`
- Worker process skeleton
- PostgreSQL 16 + Redis 7 via Docker Compose
- Drizzle schema/migrations for auth, organizations, and memberships
- Explicit development demo seed (never auto-runs in production)

#### Phase 2 — Automations

- Organization-scoped automation catalog and create flow
- Environments, schedules (interval + grace), categories, and ownership
- Server-side session and membership checks for protected UI/API routes

#### Phase 3 — Report ingestion

- Versioned report ingest API with structured metrics, errors, warnings, and artifacts
- Reporting API key mint / rotate / revoke lifecycle (admin-gated)
- Health evaluation from ingested runs

#### Phase 4 — Monitoring and incidents

- Automation health transitions (healthy → delayed → missing → recovered)
- Incident open / acknowledge / resolve flows
- Background evaluator and transactional outbox dispatch
- Development/test clock helpers for deterministic lifecycle tests

#### Phase 5 — Operational visibility

- Operational dashboard with filters and success-rate windows
- Run inspection with safe JSON redaction
- Org-scoped ops queries and stats

#### Phase 6 — Notifications and admin

- Signed outbound webhooks with encrypted channel secrets
- Notification rules, cooldowns, retries, and delivery history
- SSRF protections for webhook destinations
- Org members management, settings, audit log listing, and retention cleanup

#### Phase 7 — Open-source release packaging

- Polished README, architecture/API/integration/deployment docs
- Community files (`CONTRIBUTING`, `CODE_OF_CONDUCT`, `SECURITY`, `CHANGELOG`, `ROADMAP`, issue/PR templates)
- GitHub Actions CI, Playwright e2e, Dependabot, dependency review
- `@automon/node` SDK with typed client, retries, and examples
- OpenAPI/Swagger UI (dev by default) and exported `docs/api/openapi.json`
- Docker multi-stage images, non-root runtime users, production Compose example
- Rich development demo seed for screenshots and first-run experience

### Security

- Secrets and API keys must never be logged; webhook signing secrets shown once
- Production rejects known development default secrets
- Private/RFC1918 webhook URLs blocked unless explicitly allowed
- Targeted security review documented in `docs/security.md` and `SECURITY.md`
