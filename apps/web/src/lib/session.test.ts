import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@automon/auth";

const getSession = vi.fn();
const findFirst = vi.fn();

vi.mock("./auth", () => ({
  getAuth: () => ({
    api: {
      getSession,
    },
  }),
}));

vi.mock("./env", () => ({
  getServerEnv: () => ({
    DATABASE_URL: "postgresql://automon:automon@localhost:5433/automon",
  }),
}));

vi.mock("@automon/database", () => ({
  createDb: () => ({
    db: {
      query: {
        organizationMemberships: {
          findFirst,
        },
      },
    },
  }),
  organizationMemberships: { userId: "user_id" },
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

describe("session enforcement", () => {
  beforeEach(() => {
    getSession.mockReset();
    findFirst.mockReset();
  });

  it("does not grant access for a fake or invalid session cookie", async () => {
    getSession.mockResolvedValue(null);
    const { resolveAppSession, requireApiSession } = await import("./session");

    await expect(
      resolveAppSession(new Headers({ cookie: "better-auth.session_token=fake" })),
    ).resolves.toBeNull();
    await expect(
      requireApiSession(new Headers({ cookie: "better-auth.session_token=fake" })),
    ).rejects.toBeInstanceOf(AuthError);
  });

  it("loads an authenticated shell session for a valid Better Auth session", async () => {
    getSession.mockResolvedValue({
      user: {
        id: "user-1",
        name: "AutoMon Admin",
        email: "admin@automon.local",
      },
    });
    findFirst.mockResolvedValue({
      role: "admin",
      organization: {
        id: "org-1",
        name: "AutoMon Demo",
        slug: "automon-demo",
      },
    });

    const { resolveAppSession, requirePageSession } = await import("./session");
    const session = await resolveAppSession();

    expect(session).toEqual({
      user: {
        id: "user-1",
        name: "AutoMon Admin",
        email: "admin@automon.local",
      },
      organization: {
        id: "org-1",
        name: "AutoMon Demo",
        slug: "automon-demo",
        role: "admin",
      },
    });

    await expect(requirePageSession()).resolves.toEqual(session);
  });
});
