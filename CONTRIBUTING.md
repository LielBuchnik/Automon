# Contributing to AutoMon

Thanks for helping improve AutoMon. This guide covers local setup, quality checks, and the boundaries we expect in pull requests.

## Prerequisites

- Node.js 22+
- [pnpm](https://pnpm.io/) 10 (see `packageManager` in root `package.json`)
- Docker Desktop (for PostgreSQL and Redis)

## Local setup

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

- Web defaults to http://localhost:3000
- API defaults to http://localhost:4000 (`/health`, `/ready`)

Host ports are configurable in `.env` (`WEB_PORT`, `API_HOST_PORT`, `POSTGRES_HOST_PORT`, `REDIS_HOST_PORT`). See [docs/deployment/docker-networking.md](docs/deployment/docker-networking.md).

### Demo seed

`pnpm db:seed` loads local-only demo users. It is blocked when `NODE_ENV=production`. Never use seed credentials outside development or CI.

## Common commands

| Command             | Purpose                       |
| ------------------- | ----------------------------- |
| `pnpm db:migrate`   | Apply Drizzle migrations      |
| `pnpm db:seed`      | Explicit demo seed (non-prod) |
| `pnpm test`         | Unit and integration tests    |
| `pnpm test:e2e`     | Playwright end-to-end tests   |
| `pnpm lint`         | ESLint across the monorepo    |
| `pnpm typecheck`    | TypeScript checks             |
| `pnpm format`       | Prettier write                |
| `pnpm format:check` | Prettier check (CI)           |
| `pnpm build`        | Build all apps and packages   |

Before opening a PR, run at least:

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
```

Add or update e2e coverage when changing user-facing flows (`pnpm test:e2e` with Postgres/Redis available and demo seed applied).

## Architecture boundaries

- **Domain logic lives in `packages/domain`.** Route handlers (Fastify/Next.js) and UI components must not implement business rules, monitoring transitions, ingest validation, notification matching, or org authorization. Call domain services instead.
- **Organization context is mandatory** for tenant-scoped reads and writes. Resolve membership/role server-side; do not trust client-supplied org IDs alone.
- **Secrets are never logged.** API keys, auth secrets, webhook signing secrets, encryption keys, and plaintext channel credentials must not appear in logs, error responses, traces, or audit payloads. Prefer redaction helpers already in the domain/ops layer.
- Shared contracts belong in `packages/contracts`. Schema and migrations belong in `packages/database`.

## Pull request expectations

- Keep changes focused; prefer small PRs over mixed refactors.
- Include tests for new behavior and bug fixes when practical.
- Update docs when you change APIs, env vars, or operator workflows.
- Match existing code style; do not reformat unrelated files.
- Call out security-sensitive changes (auth, API keys, webhooks, encryption, SSRF controls).
- Fill out the PR template checklist.
- Be respectful; follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security reports

Do not open public issues for vulnerabilities. See [SECURITY.md](SECURITY.md).

## License

By contributing, you agree that your contributions are licensed under the Apache License 2.0.
