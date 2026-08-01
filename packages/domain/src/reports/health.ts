import type { AutomationHealth, RunStatus } from "@automon/database";

export function mapStatusToHealth(status: RunStatus): Exclude<AutomationHealth, "unknown"> {
  switch (status) {
    case "success":
      return "healthy";
    case "warning":
      return "warning";
    case "failure":
      return "failing";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function calculateDeadlines(
  receivedAt: Date,
  intervalSeconds: number,
  gracePeriodSeconds: number,
): { nextExpectedAt: Date; missingAt: Date } {
  const nextExpectedAt = new Date(receivedAt.getTime() + intervalSeconds * 1000);
  const missingAt = new Date(nextExpectedAt.getTime() + gracePeriodSeconds * 1000);
  return { nextExpectedAt, missingAt };
}

export type NormalizedMetric = {
  name: string;
  numericValue: number | null;
  textValue: string | null;
  unit: string | null;
};

export function normalizeMetrics(
  metrics:
    | Record<string, string | number | boolean | null>
    | Array<{
        name: string;
        numericValue?: number | null;
        textValue?: string | null;
        unit?: string | null;
      }>
    | undefined,
  maxMetrics: number,
): NormalizedMetric[] {
  if (!metrics) {
    return [];
  }

  if (Array.isArray(metrics)) {
    return metrics.slice(0, maxMetrics).map((metric) => ({
      name: metric.name,
      numericValue: metric.numericValue ?? null,
      textValue: metric.textValue ?? null,
      unit: metric.unit ?? null,
    }));
  }

  return Object.entries(metrics)
    .slice(0, maxMetrics)
    .map(([name, value]) => {
      if (typeof value === "number") {
        return { name, numericValue: value, textValue: null, unit: null };
      }
      if (typeof value === "boolean") {
        return { name, numericValue: null, textValue: String(value), unit: null };
      }
      if (value === null) {
        return { name, numericValue: null, textValue: null, unit: null };
      }
      return { name, numericValue: null, textValue: String(value), unit: null };
    })
    .filter((metric) => metric.numericValue !== null || metric.textValue !== null);
}

export function assertJsonDepth(value: unknown, maxDepth: number, depth = 0): void {
  if (depth > maxDepth) {
    throw new Error(`JSON nesting exceeds maximum depth of ${maxDepth}`);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      assertJsonDepth(item, maxDepth, depth + 1);
    }
    return;
  }
  if (value && typeof value === "object") {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      assertJsonDepth(nested, maxDepth, depth + 1);
    }
  }
}
