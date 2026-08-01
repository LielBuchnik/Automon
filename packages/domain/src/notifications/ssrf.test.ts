import { describe, expect, it } from "vitest";
import { assertSafeWebhookUrl } from "./ssrf.js";

describe("webhook SSRF policy", () => {
  it("allows https public URLs in production", () => {
    expect(
      assertSafeWebhookUrl("https://hooks.example.com/path", {
        nodeEnv: "production",
        allowPrivate: false,
      }).hostname,
    ).toBe("hooks.example.com");
  });

  it("allows localhost http in development", () => {
    expect(
      assertSafeWebhookUrl("http://localhost:9999/hook", {
        nodeEnv: "development",
        allowPrivate: false,
      }).port,
    ).toBe("9999");
  });

  it("rejects unsafe schemes and metadata hosts", () => {
    expect(() =>
      assertSafeWebhookUrl("file:///etc/passwd", { nodeEnv: "test", allowPrivate: true }),
    ).toThrow(/scheme/);
    expect(() =>
      assertSafeWebhookUrl("http://169.254.169.254/latest", {
        nodeEnv: "test",
        allowPrivate: true,
      }),
    ).toThrow(/not allowed/);
  });

  it("blocks private destinations in production unless allowed", () => {
    expect(() =>
      assertSafeWebhookUrl("https://127.0.0.1/hook", {
        nodeEnv: "production",
        allowPrivate: false,
      }),
    ).toThrow(/Private/);
    expect(() =>
      assertSafeWebhookUrl("https://127.0.0.1/hook", {
        nodeEnv: "production",
        allowPrivate: true,
      }),
    ).not.toThrow();
  });
});
