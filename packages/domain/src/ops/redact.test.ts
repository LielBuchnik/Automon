import { describe, expect, it } from "vitest";
import { redactSensitiveData } from "./redact.js";

describe("redactSensitiveData", () => {
  it("redacts nested sensitive keys without mutating original", () => {
    const original = {
      message: "ok",
      password: "hunter2",
      nested: { apiKey: "am_live_secret", count: 1 },
      list: [{ token: "abc", name: "x" }],
    };
    const redacted = redactSensitiveData(original) as typeof original;
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.nested.apiKey).toBe("[REDACTED]");
    expect(redacted.list[0]?.token).toBe("[REDACTED]");
    expect(redacted.nested.count).toBe(1);
    expect(original.password).toBe("hunter2");
    expect(original.nested.apiKey).toBe("am_live_secret");
  });
});
