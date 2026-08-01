import { describe, expect, it } from "vitest";
import {
  generateApiKeyMaterial,
  hashApiKeySecret,
  outboxIdempotencyKey,
  parseApiKeyToken,
  verifyApiKeySecret,
} from "./crypto.js";

describe("api key crypto", () => {
  it("parses generated tokens", () => {
    const material = generateApiKeyMaterial();
    expect(material.token.startsWith("am_live_")).toBe(true);
    const parsed = parseApiKeyToken(material.token);
    expect(parsed).toEqual({ keyId: material.keyId, secret: material.secret });
  });

  it("rejects malformed tokens", () => {
    expect(parseApiKeyToken("bad")).toBeNull();
    expect(parseApiKeyToken("am_test_abc_def")).toBeNull();
    expect(parseApiKeyToken("am_live_abcd_efgh")).toBeNull();
  });
  it("hashes and verifies secrets in constant-time wrapper", () => {
    const pepper = "test-pepper-at-least-32-characters-long";
    const material = generateApiKeyMaterial();
    const digest = hashApiKeySecret(pepper, material.keyId, material.secret);
    expect(verifyApiKeySecret(pepper, material.keyId, material.secret, digest)).toBe(true);
    expect(
      verifyApiKeySecret(pepper, material.keyId, "wrong-secret-value-xxxxxxxxxx", digest),
    ).toBe(false);
    expect(digest).not.toContain(material.secret);
  });

  it("builds deterministic outbox idempotency keys", () => {
    expect(outboxIdempotencyKey("run-1", "run.failure")).toBe("run:run-1:run.failure");
  });
});
