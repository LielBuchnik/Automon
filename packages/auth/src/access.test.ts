import { describe, expect, it } from "vitest";
import {
  AuthError,
  assertAuthenticated,
  assertHasRole,
  assertOrganizationMembership,
  type AppSession,
} from "./access.js";

const session: AppSession = {
  user: { id: "user-1", name: "Admin", email: "admin@automon.local" },
  organization: {
    id: "org-1",
    name: "AutoMon Demo",
    slug: "automon-demo",
    role: "admin",
  },
};

describe("access helpers", () => {
  it("rejects missing sessions", () => {
    expect(() => assertAuthenticated(null)).toThrow(AuthError);
    try {
      assertAuthenticated(null);
    } catch (error) {
      expect(error).toBeInstanceOf(AuthError);
      expect((error as AuthError).status).toBe(401);
    }
  });

  it("rejects users without organization membership", () => {
    expect(() =>
      assertOrganizationMembership({
        user: session.user,
        organization: null,
      }),
    ).toThrow(/Organization membership/);
  });

  it("enforces roles server-side", () => {
    expect(() => assertHasRole(session, ["admin"])).not.toThrow();
    expect(() => assertHasRole(session, ["viewer"])).toThrow(AuthError);
    try {
      assertHasRole(session, ["viewer"]);
    } catch (error) {
      expect((error as AuthError).status).toBe(403);
    }
  });
});
