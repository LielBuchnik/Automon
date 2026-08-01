import { Redis } from "ioredis";
import { loadEnv } from "@automon/config";
import { createDb } from "@automon/database";
import { createLogger } from "@automon/logger";
import { buildApp } from "./app.js";

async function main() {
  const env = loadEnv();
  const logger = createLogger({ name: "api", level: env.LOG_LEVEL });
  const database = createDb(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });

  await redis.connect();

  const app = await buildApp({ env, logger, database, redis });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, "Shutting down API");
    await app.close();
    await redis.quit();
    await database.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: env.API_HOST, port: env.API_PORT });
  logger.info({ host: env.API_HOST, port: env.API_PORT }, "API listening");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
