import { describe, expect, it } from "vitest";
import { createReportSchema } from "./report.js";

describe("report contract", () => {
  it("accepts a minimal success report", () => {
    const parsed = createReportSchema.parse({
      status: "success",
      message: "Validation completed",
      externalRunId: "jenkins-18472",
    });
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.status).toBe("success");
  });

  it("rejects finishedAt before startedAt", () => {
    const parsed = createReportSchema.safeParse({
      status: "failure",
      message: "bad",
      startedAt: "2026-08-01T02:00:00.000Z",
      finishedAt: "2026-08-01T01:00:00.000Z",
    });
    expect(parsed.success).toBe(false);
  });
});
