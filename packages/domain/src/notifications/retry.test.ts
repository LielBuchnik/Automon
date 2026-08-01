import { describe, expect, it } from "vitest";
import { deliveryBackoffMs, isRetryableDeliveryFailure } from "./retry.js";

describe("delivery retry classification", () => {
  it("retries network, timeout, and selected HTTP statuses", () => {
    expect(isRetryableDeliveryFailure({ networkError: true })).toBe(true);
    expect(isRetryableDeliveryFailure({ timeout: true })).toBe(true);
    expect(isRetryableDeliveryFailure({ responseStatus: 408 })).toBe(true);
    expect(isRetryableDeliveryFailure({ responseStatus: 429 })).toBe(true);
    expect(isRetryableDeliveryFailure({ responseStatus: 503 })).toBe(true);
  });

  it("does not retry most 4xx responses", () => {
    expect(isRetryableDeliveryFailure({ responseStatus: 400 })).toBe(false);
    expect(isRetryableDeliveryFailure({ responseStatus: 401 })).toBe(false);
    expect(isRetryableDeliveryFailure({ responseStatus: 404 })).toBe(false);
  });

  it("uses exponential backoff steps", () => {
    expect(deliveryBackoffMs(1)).toBe(30_000);
    expect(deliveryBackoffMs(2)).toBe(120_000);
    expect(deliveryBackoffMs(99)).toBe(7_200_000);
  });
});
