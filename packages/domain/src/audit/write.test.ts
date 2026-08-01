import { describe, expect, it, vi } from "vitest";
import { writeAuditLog } from "./write.js";

describe("audit metadata redaction", () => {
  it("redacts secrets and never stores plaintext key material", async () => {
    const insert = vi.fn().mockResolvedValue(undefined);
    const db = {
      insert: () => ({
        values: (row: Record<string, unknown>) => {
          insert(row);
          return Promise.resolve();
        },
      }),
    };

    await writeAuditLog(db as never, {
      organizationId: "org",
      actorUserId: "user",
      action: "api_key.rotated",
      resourceType: "api_key",
      resourceId: "key",
      metadata: {
        signingSecret: "super-secret",
        fullKey: "am_live_xxx",
        authorization: "Bearer x",
        name: "safe",
      },
    });

    const row = insert.mock.calls[0]?.[0] as {
      metadata: Record<string, unknown>;
    };
    expect(row.metadata.signingSecret).toBe("[REDACTED]");
    expect(row.metadata.fullKey).toBe("[REDACTED]");
    expect(row.metadata.authorization).toBe("[REDACTED]");
    expect(row.metadata.name).toBe("safe");
  });
});
