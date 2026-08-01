import { AUTOMATION_CATEGORIES, type intervalUnitSchema } from "@automon/contracts";
import type { z } from "zod";

const MIN_INTERVAL_SECONDS = 60;
const MAX_INTERVAL_SECONDS = 30 * 24 * 60 * 60;

export function normalizeSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

export function normalizeTagName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function tagSlugFromName(value: string): string {
  return normalizeSlug(value);
}

export function isValidCategory(value: string): boolean {
  return (AUTOMATION_CATEGORIES as readonly string[]).includes(value);
}

export function intervalToSeconds(value: number, unit: z.infer<typeof intervalUnitSchema>): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("Interval value must be a positive integer");
  }
  const seconds = unit === "hours" ? value * 3600 : value * 60;
  if (seconds < MIN_INTERVAL_SECONDS) {
    throw new Error(`Interval must be at least ${MIN_INTERVAL_SECONDS} seconds`);
  }
  if (seconds > MAX_INTERVAL_SECONDS) {
    throw new Error(`Interval must be at most ${MAX_INTERVAL_SECONDS} seconds`);
  }
  return seconds;
}

export function assertValidGracePeriod(seconds: number): void {
  if (!Number.isInteger(seconds) || seconds < 0) {
    throw new Error("Grace period must be zero or a positive integer");
  }
}

export function isValidIanaTimezone(timezone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function initialHealthState() {
  return {
    currentHealth: "unknown" as const,
    firstReportAt: null,
    nextExpectedAt: null,
    missingAt: null,
    waitingForFirstReport: true,
    statusMessage: "Waiting for first report",
    nextExpectedLabel: "Not scheduled until first report",
    latestReportLabel: "Never" as const,
  };
}

export function formatInterval(seconds: number): string {
  if (seconds % 3600 === 0) {
    const hours = seconds / 3600;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const minutes = Math.round(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

export { MIN_INTERVAL_SECONDS, MAX_INTERVAL_SECONDS };
