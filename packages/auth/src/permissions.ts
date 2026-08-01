import type { OrganizationRole } from "@automon/database";

export type OrganizationContext = {
  organizationId: string;
  role: OrganizationRole;
};

export function requireOrganizationContext(
  context: OrganizationContext | null | undefined,
): OrganizationContext {
  if (!context?.organizationId) {
    throw new Error("Organization context is required");
  }
  return context;
}

export function canManageOrganization(role: OrganizationRole): boolean {
  return role === "admin";
}

export function canEditContent(role: OrganizationRole): boolean {
  return role === "admin" || role === "member";
}

export function canViewOrganization(role: OrganizationRole): boolean {
  return role === "admin" || role === "member" || role === "viewer";
}

export function assertCanManageOrganization(role: OrganizationRole): void {
  if (!canManageOrganization(role)) {
    throw new Error("Admin role required");
  }
}

/** Phase 2 temporary rule: members may create automations. */
export function canCreateAutomation(role: OrganizationRole): boolean {
  return role === "admin" || role === "member";
}

export function canEditAutomation(
  role: OrganizationRole,
  primaryOwnerId: string,
  userId: string,
): boolean {
  if (role === "admin") {
    return true;
  }
  if (role === "member" && primaryOwnerId === userId) {
    return true;
  }
  return false;
}

export function canViewAutomations(role: OrganizationRole): boolean {
  return canViewOrganization(role);
}

/** Phase 3: only admins may mint, rotate, or revoke reporting API keys. */
export function canManageApiKeys(role: OrganizationRole): boolean {
  return role === "admin";
}
