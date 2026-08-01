import { randomUUID } from "node:crypto";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import type { Env } from "@automon/config";
import type { Database } from "@automon/database";
import type { Logger } from "@automon/logger";
import { parseApiKeyToken } from "@automon/domain";
import type { Redis } from "ioredis";
import { registerOpenApi } from "./openapi.js";
import { registerApiKeyRoutes } from "./routes/api-keys.js";
import { registerAutomationRoutes } from "./routes/automations.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerIncidentRoutes } from "./routes/incidents.js";
import { registerReportRoutes } from "./routes/reports.js";

export type AppDeps = {
  env: Env;
  logger: Logger;
  database: Database;
  redis: Redis;
};

export async function buildApp(deps: AppDeps) {
  const app = Fastify({
    logger: {
      level: deps.env.LOG_LEVEL,
      redact: {
        paths: ["req.headers.authorization", "headers.authorization"],
        remove: true,
      },
    },
    bodyLimit: deps.env.REPORT_MAX_BODY_BYTES,
    requestIdHeader: "x-request-id",
    genReqId: (req) => {
      const header = req.headers["x-request-id"];
      if (typeof header === "string" && header.length > 0) {
        return header;
      }
      return randomUUID();
    },
  });

  await app.register(cors, {
    origin: [deps.env.WEB_URL],
    credentials: true,
  });

  await app.register(rateLimit, {
    global: false,
    max: deps.env.REPORT_RATE_LIMIT_MAX,
    timeWindow: deps.env.REPORT_RATE_LIMIT_WINDOW_MS,
    keyGenerator: (request) => {
      const header = request.headers.authorization;
      if (typeof header === "string" && header.startsWith("Bearer ")) {
        const parsed = parseApiKeyToken(header.slice("Bearer ".length));
        if (parsed) {
          return `key:${parsed.keyId}`;
        }
      }
      return `ip:${request.ip}`;
    },
    errorResponseBuilder: () => ({
      statusCode: 429,
      error: "Too Many Requests",
      message: "Rate limit exceeded",
    }),
  });

  await registerOpenApi(app, deps.env);
  await registerHealthRoutes(app, deps);
  await registerAutomationRoutes(app, deps);
  await registerApiKeyRoutes(app, deps);
  await registerReportRoutes(app, deps);
  await registerIncidentRoutes(app, deps);

  return app;
}
