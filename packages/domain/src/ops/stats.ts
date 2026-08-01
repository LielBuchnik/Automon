import { SUCCESS_RATE_WINDOW_DAYS } from "@automon/contracts";

export { SUCCESS_RATE_WINDOW_DAYS };

export type RunStatusCounts = {
  success: number;
  warning: number;
  failure: number;
};

/**
 * Success rate = successful runs / total completed runs.
 * Completed statuses: success, warning, failure.
 * Warning and failure do not count as successful.
 */
export function calculateSuccessRate(counts: RunStatusCounts): {
  successRate: number | null;
  warningRate: number | null;
  runCount: number;
} {
  const runCount = counts.success + counts.warning + counts.failure;
  if (runCount === 0) {
    return { successRate: null, warningRate: null, runCount: 0 };
  }
  return {
    successRate: counts.success / runCount,
    warningRate: counts.warning / runCount,
    runCount,
  };
}

export function formatSuccessRate(successRate: number | null, runCount: number): string {
  if (successRate === null || runCount === 0) {
    return "No runs";
  }
  if (runCount < 5) {
    return `${(successRate * 100).toFixed(0)}% success · ${runCount} runs (low sample)`;
  }
  return `${(successRate * 100).toFixed(1)}% success · ${runCount.toLocaleString()} runs`;
}

const ATTENTION_ORDER: Record<string, number> = {
  missing: 0,
  failing: 1,
  delayed: 2,
  warning: 3,
  stuck: 4,
  running: 5,
  unknown: 6,
  healthy: 7,
  maintenance: 8,
  disabled: 9,
};

export function attentionRank(health: string): number {
  return ATTENTION_ORDER[health] ?? 50;
}

export function compareAttentionThenLatest(
  a: { currentHealth: string; latestReportAt: Date | string | null },
  b: { currentHealth: string; latestReportAt: Date | string | null },
): number {
  const rank = attentionRank(a.currentHealth) - attentionRank(b.currentHealth);
  if (rank !== 0) return rank;
  const aTime = a.latestReportAt ? new Date(a.latestReportAt).getTime() : 0;
  const bTime = b.latestReportAt ? new Date(b.latestReportAt).getTime() : 0;
  return bTime - aTime;
}

export function overdueSeconds(
  now: Date,
  health: string,
  nextExpectedAt: Date | null,
  missingAt: Date | null,
): number | null {
  if (health === "missing" && missingAt) {
    return Math.max(0, Math.floor((now.getTime() - missingAt.getTime()) / 1000));
  }
  if ((health === "delayed" || health === "missing") && nextExpectedAt) {
    return Math.max(0, Math.floor((now.getTime() - nextExpectedAt.getTime()) / 1000));
  }
  return null;
}

export function successRateWindowStart(now = new Date()): Date {
  return new Date(now.getTime() - SUCCESS_RATE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
}

export type MetricPoint = { at: string; value: number };

/** Map raw metric rows into chart series + summary stats. */
export function transformMetricSeries(
  rows: Array<{ at: Date | string; value: number; unit?: string | null }>,
): {
  points: MetricPoint[];
  unit: string | null;
  latest: number | null;
  min: number | null;
  max: number | null;
  average: number | null;
} {
  const points = rows.map((row) => ({
    at: typeof row.at === "string" ? row.at : row.at.toISOString(),
    value: row.value,
  }));
  const values = points.map((p) => p.value);
  return {
    points,
    unit: rows[0]?.unit ?? null,
    latest: values.length ? values[values.length - 1]! : null,
    min: values.length ? Math.min(...values) : null,
    max: values.length ? Math.max(...values) : null,
    average: values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
  };
}
