import { describe, expect, it } from "vitest";
import {
  attentionRank,
  calculateSuccessRate,
  compareAttentionThenLatest,
  formatSuccessRate,
  overdueSeconds,
  transformMetricSeries,
} from "./stats.js";

describe("calculateSuccessRate", () => {
  it("computes success and warning rates over completed runs", () => {
    expect(calculateSuccessRate({ success: 98, warning: 1, failure: 1 })).toEqual({
      successRate: 0.98,
      warningRate: 0.01,
      runCount: 100,
    });
  });

  it("returns null rates when there are no runs", () => {
    expect(calculateSuccessRate({ success: 0, warning: 0, failure: 0 }).successRate).toBeNull();
  });
});

describe("attention sorting", () => {
  it("ranks missing before failing before delayed before warning", () => {
    expect(attentionRank("missing")).toBeLessThan(attentionRank("failing"));
    expect(attentionRank("failing")).toBeLessThan(attentionRank("delayed"));
    expect(attentionRank("delayed")).toBeLessThan(attentionRank("warning"));
    expect(attentionRank("warning")).toBeLessThan(attentionRank("healthy"));
  });

  it("sorts attention first then latest report", () => {
    const items = [
      { currentHealth: "healthy", latestReportAt: "2026-08-01T12:00:00.000Z" },
      { currentHealth: "missing", latestReportAt: "2026-08-01T10:00:00.000Z" },
      { currentHealth: "failing", latestReportAt: "2026-08-01T11:00:00.000Z" },
    ];
    items.sort(compareAttentionThenLatest);
    expect(items.map((i) => i.currentHealth)).toEqual(["missing", "failing", "healthy"]);
  });
});

describe("overdueSeconds", () => {
  it("computes overdue for missing and delayed", () => {
    const now = new Date("2026-08-01T12:10:00.000Z");
    expect(overdueSeconds(now, "missing", null, new Date("2026-08-01T12:00:00.000Z"))).toBe(600);
    expect(overdueSeconds(now, "delayed", new Date("2026-08-01T12:05:00.000Z"), null)).toBe(300);
    expect(overdueSeconds(now, "healthy", new Date("2026-08-01T12:05:00.000Z"), null)).toBeNull();
  });
});

describe("formatSuccessRate", () => {
  it("flags low sample sizes", () => {
    expect(formatSuccessRate(1, 2)).toContain("low sample");
  });
});

describe("transformMetricSeries", () => {
  it("computes latest/min/max/average and preserves unit", () => {
    const series = transformMetricSeries([
      { at: "2026-08-01T10:00:00.000Z", value: 10, unit: "ms" },
      { at: "2026-08-01T11:00:00.000Z", value: 30, unit: "ms" },
      { at: "2026-08-01T12:00:00.000Z", value: 20, unit: "ms" },
    ]);
    expect(series.unit).toBe("ms");
    expect(series.latest).toBe(20);
    expect(series.min).toBe(10);
    expect(series.max).toBe(30);
    expect(series.average).toBe(20);
    expect(series.points).toHaveLength(3);
  });

  it("handles empty series", () => {
    expect(transformMetricSeries([])).toEqual({
      points: [],
      unit: null,
      latest: null,
      min: null,
      max: null,
      average: null,
    });
  });
});
