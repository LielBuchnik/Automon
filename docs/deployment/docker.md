# Docker deployment

Local and contributor stacks use a single Compose file at the repo root: `docker-compose.yml`.

## Services

| Service    | Image / target            | Purpose                                            |
| ---------- | ------------------------- | -------------------------------------------------- |
| `postgres` | `postgres:16-alpine`      | System of record (host port default **5433→5432**) |
| `redis`    | `redis:7-alpine`          | BullMQ broker (host **6379**)                      |
| `migrate`  | Dockerfile `migrate`      | Apply Drizzle migrations, then exit                |
| `seed`     | same image, `pnpm … seed` | Demo seed after migrate (dev)                      |
| `api`      | Dockerfile `api`          | Fastify on **4000**                                |
| `worker`   | Dockerfile `worker`       | BullMQ consumers                                   |
| `web`      | Dockerfile `web`          | Next.js on **3000**                                |

`api` / `worker` / `web` wait for healthy Postgres/Redis and a successful `seed`. `web` additionally waits for a healthy `api` (`GET /ready`).

## Commands

```bash
cp .env.example .env   # edit secrets / ports
pnpm docker:up         # docker compose up --build
pnpm docker:down       # docker compose down -v
```

## Host vs internal URLs

Browser-facing `WEB_URL`, `BETTER_AUTH_URL`, and `API_URL` must use **localhost + host-published ports**. Containers talk to Postgres/Redis/API via Docker DNS (`postgres:5432`, `redis:6379`, `api:4000`).

Full port matrix: [Docker networking](./docker-networking.md).

## Healthchecks

- Postgres: `pg_isready`
- Redis: `redis-cli ping`
- API: `fetch('http://127.0.0.1:4000/ready')`

Worker has no Compose healthcheck; it depends on Redis/Postgres readiness.
