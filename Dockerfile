FROM node:22-bookworm-slim AS base
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps ./apps

FROM base AS deps
RUN pnpm install --frozen-lockfile

FROM deps AS build
ENV DOCKER_BUILD=1
ENV DATABASE_URL=postgresql://automon:automon@postgres:5432/automon
ENV REDIS_URL=redis://redis:6379
ENV BETTER_AUTH_SECRET=docker-build-only-secret-32chars-min
ENV API_KEY_PEPPER=docker-build-only-api-key-pepper-32chars
ENV NOTIFICATION_ENCRYPTION_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
ENV BETTER_AUTH_URL=http://localhost:3000
ENV WEB_URL=http://localhost:3000
ENV API_URL=http://localhost:4000
ENV NEXT_PUBLIC_BETTER_AUTH_URL=http://localhost:3000
LABEL org.opencontainers.image.title="AutoMon" \
      org.opencontainers.image.description="Automation reliability monitoring" \
      org.opencontainers.image.version="0.1.0" \
      org.opencontainers.image.licenses="Apache-2.0"
RUN pnpm --filter @automon/config build \
 && pnpm --filter @automon/logger build \
 && pnpm --filter @automon/database build \
 && pnpm --filter @automon/auth build \
 && pnpm --filter @automon/contracts build \
 && pnpm --filter @automon/domain build \
 && pnpm --filter @automon/node build \
 && pnpm --filter @automon/api build \
 && pnpm --filter @automon/worker build \
 && pnpm --filter @automon/web build

FROM deps AS migrate
ENV NODE_ENV=production
CMD ["pnpm", "--filter", "@automon/database", "migrate"]

FROM node:22-bookworm-slim AS api
WORKDIR /app
RUN corepack enable \
 && groupadd --system automon \
 && useradd --system --gid automon --create-home automon
ENV NODE_ENV=production
COPY --from=deps /app /app
COPY --from=build /app/packages/config/dist /app/packages/config/dist
COPY --from=build /app/packages/logger/dist /app/packages/logger/dist
COPY --from=build /app/packages/database/dist /app/packages/database/dist
COPY --from=build /app/packages/database/drizzle /app/packages/database/drizzle
COPY --from=build /app/packages/auth/dist /app/packages/auth/dist
COPY --from=build /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build /app/packages/domain/dist /app/packages/domain/dist
COPY --from=build /app/apps/api/dist /app/apps/api/dist
WORKDIR /app/apps/api
USER automon
EXPOSE 4000
CMD ["node", "dist/index.js"]

FROM node:22-bookworm-slim AS worker
WORKDIR /app
RUN corepack enable \
 && groupadd --system automon \
 && useradd --system --gid automon --create-home automon
ENV NODE_ENV=production
COPY --from=deps /app /app
COPY --from=build /app/packages/config/dist /app/packages/config/dist
COPY --from=build /app/packages/logger/dist /app/packages/logger/dist
COPY --from=build /app/packages/database/dist /app/packages/database/dist
COPY --from=build /app/packages/domain/dist /app/packages/domain/dist
COPY --from=build /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build /app/apps/worker/dist /app/apps/worker/dist
WORKDIR /app/apps/worker
USER automon
CMD ["node", "dist/index.js"]

FROM node:22-bookworm-slim AS web
WORKDIR /app
RUN corepack enable \
 && groupadd --system automon \
 && useradd --system --gid automon --create-home automon
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
COPY --from=deps /app /app
COPY --from=build /app/packages/config/dist /app/packages/config/dist
COPY --from=build /app/packages/logger/dist /app/packages/logger/dist
COPY --from=build /app/packages/database/dist /app/packages/database/dist
COPY --from=build /app/packages/auth/dist /app/packages/auth/dist
COPY --from=build /app/packages/contracts/dist /app/packages/contracts/dist
COPY --from=build /app/packages/domain/dist /app/packages/domain/dist
COPY --from=build /app/apps/web/.next /app/apps/web/.next
COPY --from=build /app/apps/web/public /app/apps/web/public
WORKDIR /app/apps/web
USER automon
EXPOSE 3000
CMD ["pnpm", "start"]
