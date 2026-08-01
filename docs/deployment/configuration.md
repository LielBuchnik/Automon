# Configuration

All process configuration is validated by `@automon/config` (`packages/config/src/index.ts`) via Zod. Call `loadEnv()` / `getEnv()` after dotenv load.

Production rejects known unsafe defaults for `BETTER_AUTH_SECRET`, `API_KEY_PEPPER`, and `NOTIFICATION_ENCRYPTION_KEY` (patterns like `dev-only`, `change-me`, etc.).

Legend: **Req** = required at runtime · **Secret** = treat as confidential · defaults match `envSchema`.

## Application / runtime

| Variable    | Req | Default       | Secret | Example      | Production           |
| ----------- | --- | ------------- | ------ | ------------ | -------------------- |
| `NODE_ENV`  | yes | `development` | no     | `production` | Use `production`     |
| `LOG_LEVEL` | no  | `info`        | no     | `info`       | Prefer `info`/`warn` |

## Database / Redis

| Variable       | Req | Default | Secret | Example          | Production                          |
| -------------- | --- | ------- | ------ | ---------------- | ----------------------------------- |
| `DATABASE_URL` | yes | —       | yes    | `postgresql://…` | Managed Postgres; TLS preferred     |
| `REDIS_URL`    | yes | —       | yes    | `redis://…`      | Managed Redis; auth + TLS preferred |

## Authentication / public URLs

| Variable             | Req | Default | Secret | Example                   | Production                         |
| -------------------- | --- | ------- | ------ | ------------------------- | ---------------------------------- |
| `BETTER_AUTH_SECRET` | yes | —       | yes    | random ≥32 chars          | Unique; never reuse `.env.example` |
| `BETTER_AUTH_URL`    | yes | —       | no     | `https://app.example.com` | Public HTTPS origin                |
| `WEB_URL`            | yes | —       | no     | `https://app.example.com` | Same-origin with auth URL typical  |
| `API_URL`            | yes | —       | no     | `https://api.example.com` | Public API base                    |

## API keys / webhook cryptography

| Variable                      | Req | Default | Secret | Example          | Production                                       |
| ----------------------------- | --- | ------- | ------ | ---------------- | ------------------------------------------------ |
| `API_KEY_PEPPER`              | yes | —       | yes    | random ≥32 chars | Unique pepper; rotating requires re-hashing keys |
| `NOTIFICATION_ENCRYPTION_KEY` | yes | —       | yes    | 64 hex chars     | Unique AES-256 material                          |

## Webhooks / retention

| Variable                     | Req | Default   | Secret | Example   | Production                                               |
| ---------------------------- | --- | --------- | ------ | --------- | -------------------------------------------------------- |
| `ALLOW_PRIVATE_WEBHOOK_URLS` | no  | `false`   | no     | `false`   | Keep `false` unless private destinations are intentional |
| `WEBHOOK_DEFAULT_TIMEOUT_MS` | no  | `10000`   | no     | `10000`   | 1000–60000                                               |
| `RETENTION_BATCH_SIZE`       | no  | `100`     | no     | `100`     | Tune to load                                             |
| `RETENTION_INTERVAL_MS`      | no  | `3600000` | no     | `3600000` |                                                          |

## Report limits / rate limits

| Variable                      | Req | Default   | Secret | Example   | Production      |
| ----------------------------- | --- | --------- | ------ | --------- | --------------- |
| `REPORT_MAX_BODY_BYTES`       | no  | `1048576` | no     | `1048576` | Raise carefully |
| `REPORT_MAX_METRICS`          | no  | `50`      | no     | `50`      |                 |
| `REPORT_MAX_ERRORS`           | no  | `50`      | no     | `50`      |                 |
| `REPORT_MAX_WARNINGS`         | no  | `50`      | no     | `50`      |                 |
| `REPORT_MAX_ARTIFACTS`        | no  | `20`      | no     | `20`      |                 |
| `REPORT_MAX_STRING_LENGTH`    | no  | `4000`    | no     | `4000`    |                 |
| `REPORT_MAX_JSON_DEPTH`       | no  | `8`       | no     | `8`       |                 |
| `REPORT_RATE_LIMIT_MAX`       | no  | `120`     | no     | `120`     | Per window      |
| `REPORT_RATE_LIMIT_WINDOW_MS` | no  | `60000`   | no     | `60000`   |                 |

## Worker intervals / test helpers

| Variable                      | Req | Default | Secret | Example | Production                      |
| ----------------------------- | --- | ------- | ------ | ------- | ------------------------------- |
| `EVALUATOR_INTERVAL_MS`       | no  | `60000` | no     | `60000` |                                 |
| `EVALUATOR_BATCH_SIZE`        | no  | `100`   | no     | `100`   | 1–500                           |
| `OUTBOX_BATCH_SIZE`           | no  | `50`    | no     | `50`    | 1–500                           |
| `OUTBOX_POLL_INTERVAL_MS`     | no  | `5000`  | no     | `5000`  |                                 |
| `NOTIFICATION_FORCE_FAIL`     | no  | `false` | no     | `false` | Dev/test only                   |
| `ENABLE_TEST_CLOCK_ENDPOINTS` | no  | `false` | no     | `false` | **Must be false in production** |

## OpenAPI / Swagger UI

| Variable         | Req | Default | Secret | Example | Production                                              |
| ---------------- | --- | ------- | ------ | ------- | ------------------------------------------------------- |
| `ENABLE_OPENAPI` | no  | unset   | no     | `false` | Unset → on outside production; prefer off in production |

## API listen / ports

| Variable             | Req | Default   | Secret | Example   | Production                              |
| -------------------- | --- | --------- | ------ | --------- | --------------------------------------- |
| `API_HOST`           | no  | `0.0.0.0` | no     | `0.0.0.0` | Bind appropriately behind reverse proxy |
| `API_PORT`           | no  | `4000`    | no     | `4000`    |                                         |
| `WEB_PORT`           | no  | `3000`    | no     | `3000`    | Compose host publish only               |
| `API_HOST_PORT`      | no  | `4000`    | no     | `4000`    | Compose host publish only               |
| `POSTGRES_HOST_PORT` | no  | `5433`    | no     | `5433`    | Compose host publish only               |
| `REDIS_HOST_PORT`    | no  | `6379`    | no     | `6379`    | Compose host publish only               |

See [Docker networking](./docker-networking.md).

## Demo seed (development only)

| Variable               | Req | Default                | Secret | Example               | Production                     |
| ---------------------- | --- | ---------------------- | ------ | --------------------- | ------------------------------ |
| `SEED_ADMIN_EMAIL`     | no  | `admin@automon.local`  | yes\*  | demo email            | Never use                      |
| `SEED_ADMIN_PASSWORD`  | no  | `password123`          | yes\*  | demo password         | Never use                      |
| `SEED_MEMBER_EMAIL`    | no  | `member@automon.local` | yes\*  |                       | Never use                      |
| `SEED_MEMBER_PASSWORD` | no  | `password123`          | yes\*  |                       | Never use                      |
| `SEED_VIEWER_EMAIL`    | no  | `viewer@automon.local` | yes\*  |                       | Never use                      |
| `SEED_VIEWER_PASSWORD` | no  | `password123`          | yes\*  |                       | Never use                      |
| `SEED_ORG_NAME`        | no  | `AutoMon Demo`         | no     | `AutoMon Demo`        | N/A                            |
| `SEED_ORG_SLUG`        | no  | `automon-demo`         | no     | `automon-demo`        | N/A                            |
| `ALLOW_DEMO_SEED`      | no  | `false`                | no     | `true` (Compose seed) | Production always refuses seed |

\* Seed credentials must never leave local/dev environments.

## Web-only (not in `@automon/config`)

| Variable                      | Notes                                                                 |
| ----------------------------- | --------------------------------------------------------------------- |
| `NEXT_PUBLIC_BETTER_AUTH_URL` | Browser-visible Better Auth base; keep aligned with `BETTER_AUTH_URL` |

Example values for local Compose: `.env.example`.
