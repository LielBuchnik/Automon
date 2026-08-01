import type { OrganizationRole } from "@automon/database";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
};

export type OrganizationMembership = {
  id: string;
  name: string;
  slug: string;
  role: OrganizationRole;
};

/**
 * Server-resolved application session.
 * Never construct this from client-provided userId/organizationId/role.
 */
export type AppSession = {
  user: SessionUser;
  organization: OrganizationMembership | null;
};

export class AuthError extends Error {
  readonly status: 401 | 403;

  constructor(status: 401 | 403, message: string) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export function assertAuthenticated(session: AppSession | null | undefined): AppSession {
  if (!session?.user?.id) {
    throw new AuthError(401, "Authentication required");
  }
  return session;
}

export function assertOrganizationMembership(session: AppSession): OrganizationMembership {
  assertAuthenticated(session);
  if (!session.organization) {
    throw new AuthError(403, "Organization membership required");
  }
  return session.organization;
}

export function assertHasRole(
  session: AppSession,
  allowed: OrganizationRole[],
): OrganizationMembership {
  const membership = assertOrganizationMembership(session);
  if (!allowed.includes(membership.role)) {
    throw new AuthError(403, "Insufficient role");
  }
  return membership;
}
