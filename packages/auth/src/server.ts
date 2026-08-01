import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Env } from "@automon/config";
import { account, session, user, verification, type Database } from "@automon/database";

export type CreateAuthOptions = {
  db: Database["db"];
  env: Pick<Env, "BETTER_AUTH_SECRET" | "BETTER_AUTH_URL" | "WEB_URL">;
};

export function createAuth({ db, env }: CreateAuthOptions) {
  return betterAuth({
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user,
        session,
        account,
        verification,
      },
    }),
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: [env.WEB_URL],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
    },
    user: {
      additionalFields: {},
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;
