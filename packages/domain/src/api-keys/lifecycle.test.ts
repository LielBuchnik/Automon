import { describe, expect, it } from "vitest";
import { isApiKeyValidAt, overlapEndsAt } from "./lifecycle.js";

describe("API key rotation overlap", () => {
  const now = new Date("2026-08-01T12:00:00.000Z");

  it("calculates overlap deadlines", () => {
    expect(overlapEndsAt("none", now)?.toISOString()).toBe(now.toISOString());
    expect(overlapEndsAt("15m", now)?.toISOString()).toBe("2026-08-01T12:15:00.000Z");
    expect(overlapEndsAt("1h", now)?.toISOString()).toBe("2026-08-01T13:00:00.000Z");
    expect(overlapEndsAt("24h", now)?.toISOString()).toBe("2026-08-02T12:00:00.000Z");
  });

  it("accepts keys during overlap and rejects after", () => {
    expect(
      isApiKeyValidAt({
        revokedAt: null,
        expiresAt: null,
        replacedByKeyId: "new-key",
        rotationOverlapEndsAt: new Date("2026-08-01T13:00:00.000Z"),
        now,
      }),
    ).toBe(true);

    expect(
      isApiKeyValidAt({
        revokedAt: null,
        expiresAt: null,
        replacedByKeyId: "new-key",
        rotationOverlapEndsAt: new Date("2026-08-01T11:00:00.000Z"),
        now,
      }),
    ).toBe(false);
  });

  it("rejects revoked keys immediately", () => {
    expect(
      isApiKeyValidAt({
        revokedAt: now,
        expiresAt: null,
        replacedByKeyId: null,
        rotationOverlapEndsAt: null,
        now,
      }),
    ).toBe(false);
  });
});
