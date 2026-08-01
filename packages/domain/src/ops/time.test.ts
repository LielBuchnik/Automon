import { describe, expect, it } from "vitest";
import { formatDurationSeconds, formatRelativeTime } from "./time.js";

describe("formatRelativeTime", () => {
  const now = new Date("2026-08-01T12:00:00.000Z");

  it("formats past and future offsets", () => {
    expect(formatRelativeTime(new Date("2026-08-01T11:52:00.000Z"), now)).toBe("8 minutes ago");
    expect(formatRelativeTime(new Date("2026-08-01T12:02:00.000Z"), now)).toBe("in 2 minutes");
  });
});

describe("formatDurationSeconds", () => {
  it("formats human durations", () => {
    expect(formatDurationSeconds(45)).toBe("45s");
    expect(formatDurationSeconds(120)).toBe("2 minutes");
    expect(formatDurationSeconds(3700)).toBe("1h 1m");
  });
});
