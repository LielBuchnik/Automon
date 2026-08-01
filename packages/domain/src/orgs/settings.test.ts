import { describe, expect, it } from "vitest";
import { retentionCutoff } from "./settings.js";

describe("retentionCutoff", () => {
  it("computes organization-specific cutoffs", () => {
    const now = new Date("2026-08-01T00:00:00.000Z");
    expect(retentionCutoff(now, 7).toISOString()).toBe("2026-07-25T00:00:00.000Z");
    expect(retentionCutoff(now, 90).toISOString()).toBe("2026-05-03T00:00:00.000Z");
  });
});
