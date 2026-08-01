import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import {
  AuthError,
  assertAuthenticated,
  assertOrganizationMembership,
  type AppSession,
} from "@automon/auth";
import { createDb, organizationMemberships } from "@automon/database";
import { getAuth } from "./auth";
import { getServerEnv } from "./env";

export type { AppSession };

const globalForDb = globalThis as unknown as {
  automonSessionDb?: ReturnType<typeof createDb>;
};

function getDb() {
  if (!globalForDb.automonSessionDb) {
    globalForDb.automonSessionDb = createDb(getServerEnv().DATABASE_URL);
  }
  return globalForDb.automonSessionDb;
}

/**
 * Resolve the current session from Better Auth + org membership.
 * Cookie presence alone is never sufficient authorization.
 */
export async function resolveAppSession(requestHeaders?: Headers): Promise<AppSession | null> {
  const session = await getAuth().api.getSession({
    headers: requestHeaders ?? (await headers()),
  });

  if (!session?.user) {
    return null;
  }

  const { db } = getDb();
  const membership = await db.query.organizationMemberships.findFirst({
    where: eq(organizationMemberships.userId, session.user.id),
    with: {
      organization: true,
    },
  });

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    },
    organization: membership
      ? {
          id: membership.organization.id,
          name: membership.organization.name,
          slug: membership.organization.slug,
          role: membership.role,
        }
      : null,
  };
}

/** @deprecated Prefer resolveAppSession / requirePageSession. */
export async function getAppSession(): Promise<AppSession | null> {
  return resolveAppSession();
}

export async function requirePageSession(): Promise<AppSession> {
  const session = await resolveAppSession();
  if (!session) {
    redirect("/login");
  }
  return assertAuthenticated(session);
}

export async function requirePageOrganization(): Promise<AppSession> {
  const session = await requirePageSession();
  assertOrganizationMembership(session);
  return session;
}

export async function requireApiSession(requestHeaders: Headers): Promise<AppSession> {
  const session = await resolveAppSession(requestHeaders);
  return assertAuthenticated(session);
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof AuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  return Response.json({ error: "Internal server error" }, { status: 500 });
}
