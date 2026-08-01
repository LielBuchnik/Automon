import { describe, expect, it } from "vitest";
import { decideHealthTransition } from "./transitions.js";

const base = {
  now: new Date("2026-08-01T12:00:00.000Z"),
  monitoringEnabled: true,
  currentHealth: "healthy" as const,
  nextExpectedAt: new Date("2026-08-01T11:55:00.000Z"),
  missingAt: new Date("2026-08-01T12:05:00.000Z"),
  firstReportAt: new Date("2026-08-01T10:00:00.000Z"),
  monitoringStartsAt: null,
  inMaintenance: false,
  gracePeriodSeconds: 300,
};

describe("decideHealthTransition", () => {
  it("transitions healthy/warning/failing to delayed", () => {
    expect(decideHealthTransition(base).action).toBe("delayed");
    expect(decideHealthTransition({ ...base, currentHealth: "warning" }).action).toBe("delayed");
    expect(decideHealthTransition({ ...base, currentHealth: "failing" }).action).toBe("delayed");
  });

  it("does not re-enter delayed", () => {
    expect(decideHealthTransition({ ...base, currentHealth: "delayed" }).action).toBe("none");
  });

  it("transitions delayed to missing after grace", () => {
    expect(
      decideHealthTransition({
        ...base,
        currentHealth: "delayed",
        now: new Date("2026-08-01T12:06:00.000Z"),
      }).action,
    ).toBe("missing");
  });

  it("ignores unknown without first report or start", () => {
    expect(
      decideHealthTransition({
        ...base,
        currentHealth: "unknown",
        firstReportAt: null,
        monitoringStartsAt: null,
        nextExpectedAt: null,
        missingAt: null,
      }).action,
    ).toBe("none");
  });

  it("seeds deadlines from monitoring_starts_at", () => {
    const decision = decideHealthTransition({
      ...base,
      currentHealth: "unknown",
      firstReportAt: null,
      nextExpectedAt: null,
      missingAt: null,
      monitoringStartsAt: new Date("2026-08-01T11:00:00.000Z"),
    });
    expect(decision.action).toBe("seed_deadlines");
  });

  it("ignores disabled and maintenance", () => {
    expect(
      decideHealthTransition({ ...base, monitoringEnabled: false, currentHealth: "disabled" })
        .action,
    ).toBe("none");
    expect(decideHealthTransition({ ...base, inMaintenance: true }).action).toBe("none");
  });

  it("does not re-enter missing", () => {
    expect(
      decideHealthTransition({
        ...base,
        currentHealth: "missing",
        now: new Date("2026-08-01T12:06:00.000Z"),
      }).action,
    ).toBe("none");
  });

  it("transitions warning/failing/healthy through missing after grace", () => {
    const overdue = {
      ...base,
      now: new Date("2026-08-01T12:06:00.000Z"),
    };
    expect(decideHealthTransition({ ...overdue, currentHealth: "healthy" }).action).toBe("missing");
    expect(decideHealthTransition({ ...overdue, currentHealth: "warning" }).action).toBe("missing");
    expect(decideHealthTransition({ ...overdue, currentHealth: "failing" }).action).toBe("missing");
  });
});
