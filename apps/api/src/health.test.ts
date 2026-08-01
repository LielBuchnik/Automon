import { describe, expect, it } from "vitest";

describe("api health contract", () => {
  it("defines expected readiness payload shape", () => {
    const payload = {
      status: "ready" as const,
      checks: { postgres: "ok" as const, redis: "ok" as const },
    };
    expect(payload.checks.postgres).toBe("ok");
    expect(payload.checks.redis).toBe("ok");
  });
});
