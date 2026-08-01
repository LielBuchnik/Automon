import { describe, expect, it } from "vitest";
import { createAutomationSchema, listAutomationsQuerySchema } from "./automation.js";

describe("automation contracts", () => {
  it("accepts a valid create payload", () => {
    const parsed = createAutomationSchema.parse({
      name: "Nightly billing",
      slug: "nightly-billing",
      description: "Checks billing",
      category: "billing",
      primaryOwnerId: "user-1",
      tags: ["billing"],
      enabled: true,
      environmentId: "11111111-1111-1111-1111-111111111111",
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes",
      gracePeriodSeconds: 300,
      timezone: "UTC",
    });
    expect(parsed.slug).toBe("nightly-billing");
  });

  it("parses list query defaults", () => {
    const parsed = listAutomationsQuerySchema.parse({});
    expect(parsed.sort).toBe("attention");
    expect(parsed.quick).toBe("all");
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(20);
  });
});
