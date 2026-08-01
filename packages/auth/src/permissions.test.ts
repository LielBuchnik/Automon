import { describe, expect, it } from "vitest";
import {
  canCreateAutomation,
  canEditAutomation,
  canEditContent,
  canManageApiKeys,
  canManageOrganization,
  canViewOrganization,
  requireOrganizationContext,
} from "./permissions.js";

describe("permissions", () => {
  it("requires organization context", () => {
    expect(() => requireOrganizationContext(null)).toThrow(/Organization context/);
    expect(
      requireOrganizationContext({ organizationId: "org-1", role: "viewer" }).organizationId,
    ).toBe("org-1");
  });

  it("enforces role capabilities", () => {
    expect(canManageOrganization("admin")).toBe(true);
    expect(canManageOrganization("member")).toBe(false);
    expect(canEditContent("member")).toBe(true);
    expect(canEditContent("viewer")).toBe(false);
    expect(canViewOrganization("viewer")).toBe(true);
  });

  it("enforces automation create/edit rules", () => {
    expect(canCreateAutomation("admin")).toBe(true);
    expect(canCreateAutomation("member")).toBe(true);
    expect(canCreateAutomation("viewer")).toBe(false);
    expect(canEditAutomation("admin", "owner-1", "other")).toBe(true);
    expect(canEditAutomation("member", "owner-1", "owner-1")).toBe(true);
    expect(canEditAutomation("member", "owner-1", "other")).toBe(false);
    expect(canEditAutomation("viewer", "owner-1", "owner-1")).toBe(false);
  });

  it("restricts API key management to admins", () => {
    expect(canManageApiKeys("admin")).toBe(true);
    expect(canManageApiKeys("member")).toBe(false);
    expect(canManageApiKeys("viewer")).toBe(false);
  });
});
