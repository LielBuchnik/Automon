import { eq } from "drizzle-orm";
import {
  AuthError,
  assertAuthenticated,
  assertOrganizationMembership,
  createAuth,
  type AppSession,
  type Auth,
} from "@automon/auth";
import { organizationMemberships, type Database } from "@automon/database";
import type { Env } from "@automon/config";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Actor } from "@automon/domain";

export type AuthContext = {
  auth: Auth;
  database: Database;
  env: Env;
};

export function createApiAuth(deps: Pick<AuthContext, "database" | "env">): Auth {
  return createAuth({
    db: deps.database.db,
    env: deps.env,
  });
}

function toHeaders(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (typeof value === "string") {
      headers.set(key, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        headers.append(key, item);
      }
    }
  }
  return headers;
}

export async function resolveRequestSession(
  request: FastifyRequest,
  deps: AuthContext,
): Promise<AppSession | null> {
  const session = await deps.auth.api.getSession({
    headers: toHeaders(request),
  });

  if (!session?.user) {
    return null;
  }

  const membership = await deps.database.db.query.organizationMemberships.findFirst({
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

export async function requireActor(
  request: FastifyRequest,
  reply: FastifyReply,
  deps: AuthContext,
): Promise<Actor | null> {
  try {
    const session = await resolveRequestSession(request, deps);
    const authenticated = assertAuthenticated(session);
    const organization = assertOrganizationMembership(authenticated);
    return {
      userId: authenticated.user.id,
      organizationId: organization.id,
      role: organization.role,
    };
  } catch (error) {
    if (error instanceof AuthError) {
      reply.status(error.status).send({ error: error.message });
      return null;
    }
    throw error;
  }
}
