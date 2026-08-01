import type { AutomationHealth } from "@automon/database";

export type TransitionDecision =
  | { action: "none" }
  | { action: "delayed" }
  | { action: "missing" }
  | { action: "seed_deadlines"; nextExpectedAt: Date; missingAt: Date };

/**
 * Pure health-transition decision for the monitoring evaluator.
 * Accepts `now` for testable clocks.
 */
export function decideHealthTransition(args: {
  now: Date;
  monitoringEnabled: boolean;
  currentHealth: AutomationHealth;
  nextExpectedAt: Date | null;
  missingAt: Date | null;
  firstReportAt: Date | null;
  monitoringStartsAt: Date | null;
  inMaintenance: boolean;
  gracePeriodSeconds: number;
}): TransitionDecision {
  if (!args.monitoringEnabled || args.currentHealth === "disabled") {
    return { action: "none" };
  }
  if (args.inMaintenance || args.currentHealth === "maintenance") {
    return { action: "none" };
  }

  let nextExpectedAt = args.nextExpectedAt;
  let missingAt = args.missingAt;

  if (
    args.firstReportAt === null &&
    args.monitoringStartsAt &&
    args.now.getTime() >= args.monitoringStartsAt.getTime() &&
    (!nextExpectedAt || !missingAt)
  ) {
    nextExpectedAt = args.monitoringStartsAt;
    missingAt = new Date(args.monitoringStartsAt.getTime() + args.gracePeriodSeconds * 1000);
    return { action: "seed_deadlines", nextExpectedAt, missingAt };
  }

  if (args.firstReportAt === null && !args.monitoringStartsAt) {
    return { action: "none" };
  }

  if (missingAt && args.now.getTime() >= missingAt.getTime()) {
    if (args.currentHealth === "missing") {
      return { action: "none" };
    }
    if (
      args.currentHealth === "healthy" ||
      args.currentHealth === "warning" ||
      args.currentHealth === "failing" ||
      args.currentHealth === "delayed" ||
      args.currentHealth === "unknown"
    ) {
      return { action: "missing" };
    }
    return { action: "none" };
  }

  if (nextExpectedAt && args.now.getTime() >= nextExpectedAt.getTime()) {
    if (args.currentHealth === "delayed" || args.currentHealth === "missing") {
      return { action: "none" };
    }
    if (
      args.currentHealth === "healthy" ||
      args.currentHealth === "warning" ||
      args.currentHealth === "failing" ||
      args.currentHealth === "unknown"
    ) {
      return { action: "delayed" };
    }
  }

  return { action: "none" };
}
