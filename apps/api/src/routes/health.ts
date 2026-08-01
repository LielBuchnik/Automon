import type { FastifyInstance } from "fastify";
import type { AppDeps } from "../app.js";

export async function registerHealthRoutes(app: FastifyInstance, deps: AppDeps) {
  app.get("/health", async () => {
    return {
      status: "ok",
      service: "api",
      timestamp: new Date().toISOString(),
    };
  });

  app.get("/ready", async (_request, reply) => {
    const checks: Record<string, "ok" | "error"> = {
      postgres: "ok",
      redis: "ok",
    };

    try {
      await deps.database.ping();
    } catch {
      checks.postgres = "error";
    }

    try {
      const pong = await deps.redis.ping();
      if (pong !== "PONG") {
        checks.redis = "error";
      }
    } catch {
      checks.redis = "error";
    }

    const ready = checks.postgres === "ok" && checks.redis === "ok";

    return reply.status(ready ? 200 : 503).send({
      status: ready ? "ready" : "not_ready",
      checks,
      timestamp: new Date().toISOString(),
    });
  });
}
