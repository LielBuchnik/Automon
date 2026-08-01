import { createAuth, type Auth } from "@automon/auth";
import { createDb } from "@automon/database";
import { getServerEnv } from "./env";

const globalForAuth = globalThis as unknown as {
  automonDb?: ReturnType<typeof createDb>;
  automonAuth?: Auth;
};

function getDb() {
  if (!globalForAuth.automonDb) {
    globalForAuth.automonDb = createDb(getServerEnv().DATABASE_URL);
  }
  return globalForAuth.automonDb;
}

/**
 * Lazy singleton auth instance.
 *
 * Why lazy:
 * - Next.js may evaluate route modules at build time without runtime secrets.
 * - Runtime requests must validate env via getServerEnv() before creating auth.
 *
 * Why singleton:
 * - Avoid creating a new Better Auth + DB client on every request.
 * - Cached on globalThis for Next.js hot reload / serverless reuse in dev.
 *
 * This does not weaken session checks: handlers still call getAuth().api.getSession
 * against the database-backed session store for every protected request.
 */
export function getAuth(): Auth {
  if (!globalForAuth.automonAuth) {
    globalForAuth.automonAuth = createAuth({
      db: getDb().db,
      env: getServerEnv(),
    });
  }
  return globalForAuth.automonAuth;
}
