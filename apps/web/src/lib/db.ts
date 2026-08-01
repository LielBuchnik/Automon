import { createDb } from "@automon/database";
import { getServerEnv } from "./env";

const globalForDb = globalThis as unknown as {
  automonWebDb?: ReturnType<typeof createDb>;
};

/**
 * Lazy singleton database client for server components and actions.
 */
export function getDb() {
  if (!globalForDb.automonWebDb) {
    globalForDb.automonWebDb = createDb(getServerEnv().DATABASE_URL);
  }
  return globalForDb.automonWebDb;
}
