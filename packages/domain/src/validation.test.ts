import { describe, expect, it } from "vitest";
import {
  assertValidGracePeriod,
  initialHealthState,
  intervalToSeconds,
  isValidCategory,
  isValidIanaTimezone,
  normalizeSlug,
  normalizeTagName,
  tagSlugFromName,
} from "./validation.js";

describe("validation helpers", () => {
  it("normalizes slugs", () => {
    expect(normalizeSlug(" Daily Customer Validation ")).toBe("daily-customer-validation");
    expect(normalizeSlug("API__Test!!")).toBe("api-test");
  });

  it("normalizes tags case-insensitively for slugs", () => {
    expect(normalizeTagName("  Billing  QA ")).toBe("Billing QA");
    expect(tagSlugFromName("Billing QA")).toBe("billing-qa");
    expect(tagSlugFromName("billing   qa")).toBe("billing-qa");
  });

  it("validates categories", () => {
    expect(isValidCategory("etl")).toBe(true);
    expect(isValidCategory("not-a-category")).toBe(false);
  });

  it("validates intervals and grace periods", () => {
    expect(intervalToSeconds(15, "minutes")).toBe(900);
    expect(intervalToSeconds(2, "hours")).toBe(7200);
    expect(() => intervalToSeconds(0, "minutes")).toThrow(/positive/);
    expect(() => intervalToSeconds(30, "minutes")).not.toThrow();
    expect(() => assertValidGracePeriod(-1)).toThrow(/Grace period/);
    expect(() => assertValidGracePeriod(0)).not.toThrow();
  });

  it("validates IANA timezones", () => {
    expect(isValidIanaTimezone("UTC")).toBe(true);
    expect(isValidIanaTimezone("America/New_York")).toBe(true);
    expect(isValidIanaTimezone("Not/A_Zone")).toBe(false);
  });

  it("starts in unknown / waiting-for-first-report state", () => {
    const state = initialHealthState();
    expect(state.currentHealth).toBe("unknown");
    expect(state.nextExpectedAt).toBeNull();
    expect(state.missingAt).toBeNull();
    expect(state.waitingForFirstReport).toBe(true);
  });
});
