import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Redis } from "ioredis";
import { loadEnv } from "@automon/config";
import { createDb } from "@automon/database";
import { createLogger } from "@automon/logger";
import { buildApp } from "./app.js";

/**
 * Export the OpenAPI document for release artifacts / SDK generation.
 * Usage: pnpm --filter @automon/api openapi:export
 */
async function main() {
  process.env.ENABLE_OPENAPI = process.env.ENABLE_OPENAPI ?? "true";
  const env = loadEnv();
  const logger = createLogger({ name: "openapi-export", level: "silent" });
  const database = createDb(env.DATABASE_URL);
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1, lazyConnect: true });

  try {
    await redis.connect().catch(() => {
      // Redis is unused for schema export; tolerate offline Redis.
    });
    const app = await buildApp({ env, logger, database, redis });
    await app.ready();
    const document = app.swagger();
    const outDir = resolve(dirname(fileURLToPath(import.meta.url)), "../../../docs/api");
    mkdirSync(outDir, { recursive: true });
    const outFile = resolve(outDir, "openapi.json");
    writeFileSync(outFile, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    process.stdout.write(`Wrote ${outFile}\n`);
    await app.close();
  } finally {
    await redis.quit().catch(() => undefined);
    await database.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
