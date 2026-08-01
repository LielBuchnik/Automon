import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadEnv } from "@automon/config";
import { createLogger } from "@automon/logger";

const env = loadEnv();
const logger = createLogger({ name: "database-migrate", level: env.LOG_LEVEL });

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsFolder = path.join(__dirname, "..", "drizzle");

async function main() {
  const client = postgres(env.DATABASE_URL, { max: 1 });
  const db = drizzle(client);

  logger.info({ migrationsFolder }, "Running database migrations");
  await migrate(db, { migrationsFolder });
  await client.end({ timeout: 5 });
  logger.info("Migrations complete");
}

main().catch((error) => {
  logger.error({ err: error }, "Migration failed");
  process.exit(1);
});
