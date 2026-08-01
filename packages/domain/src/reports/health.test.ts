import { describe, expect, it } from "vitest";
import {
  assertJsonDepth,
  calculateDeadlines,
  mapStatusToHealth,
  normalizeMetrics,
} from "./health.js";

describe("report health helpers", () => {
  it("maps statuses to health", () => {
    expect(mapStatusToHealth("success")).toBe("healthy");
    expect(mapStatusToHealth("warning")).toBe("warning");
    expect(mapStatusToHealth("failure")).toBe("failing");
  });

  it("calculates first-report deadlines from received_at", () => {
    const receivedAt = new Date("2026-08-01T12:00:00.000Z");
    const { nextExpectedAt, missingAt } = calculateDeadlines(receivedAt, 3600, 300);
    expect(nextExpectedAt.toISOString()).toBe("2026-08-01T13:00:00.000Z");
    expect(missingAt.toISOString()).toBe("2026-08-01T13:05:00.000Z");
  });

  it("normalizes metric maps and arrays", () => {
    expect(normalizeMetrics({ sent: 10, label: "ok" }, 50)).toEqual([
      { name: "sent", numericValue: 10, textValue: null, unit: null },
      { name: "label", numericValue: null, textValue: "ok", unit: null },
    ]);
    expect(
      normalizeMetrics([{ name: "a", numericValue: 1, textValue: null, unit: "ms" }], 50),
    ).toEqual([{ name: "a", numericValue: 1, textValue: null, unit: "ms" }]);
  });

  it("enforces JSON depth limits", () => {
    expect(() => assertJsonDepth({ a: { b: { c: 1 } } }, 2)).toThrow(/depth/);
    expect(() => assertJsonDepth({ a: { b: 1 } }, 2)).not.toThrow();
  });
});
