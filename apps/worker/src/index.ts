import { Redis } from "ioredis";
import { loadEnv } from "@automon/config";
import { createDb } from "@automon/database";
import { createLogger } from "@automon/logger";

/**
 * Phase 1 worker skeleton.
 * BullMQ consumers added in later phases must treat delivery as at-least-once
 * and remain idempotent (e.g. via notification_deliveries.idempotency_key).
 */
async function main() {
  const env = loadEnv();
  const logger = createLogger({ name: "worker", level: env.LOG_LEVEL });

  logger.info("Validating worker dependencies");

  const database = createDb(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });

  const runtime: { heartbeat?: NodeJS.Timeout; shuttingDown: boolean } = {
    shuttingDown: false,
  };

  const shutdown = async (signal: string) => {
    if (runtime.shuttingDown) {
      return;
    }
    runtime.shuttingDown = true;
    logger.info({ signal }, "Shutting down worker");
    if (runtime.heartbeat) {
      clearInterval(runtime.heartbeat);
    }
    try {
      await redis.quit();
    } catch (error) {
      logger.warn({ err: error }, "Redis quit failed during shutdown");
    }
    try {
      await database.close();
    } catch (error) {
      logger.warn({ err: error }, "Database close failed during shutdown");
    }
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await redis.connect();
    await database.ping();
    const pong = await redis.ping();
    if (pong !== "PONG") {
      throw new Error(`Unexpected Redis ping response: ${pong}`);
    }
  } catch (error) {
    logger.error({ err: error }, "Worker startup failed");
    await redis.quit().catch(() => undefined);
    await database.close().catch(() => undefined);
    process.exit(1);
  }

  logger.info("Worker dependencies ready (Phase 1 skeleton; no queues yet)");

  runtime.heartbeat = setInterval(() => {
    logger.debug("Worker heartbeat");
  }, 60_000);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
