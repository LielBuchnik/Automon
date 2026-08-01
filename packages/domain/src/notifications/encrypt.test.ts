import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, parseNotificationEncryptionKey } from "./encrypt.js";

const KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("notification encryption", () => {
  it("round-trips plaintext", () => {
    const envelope = encryptSecret('{"url":"https://example.com"}', KEY);
    expect(decryptSecret(envelope, KEY)).toBe('{"url":"https://example.com"}');
  });

  it("produces distinct ciphertext for the same plaintext", () => {
    const a = encryptSecret("same", KEY);
    const b = encryptSecret("same", KEY);
    expect(a).not.toBe(b);
  });

  it("detects tampering", () => {
    const envelope = encryptSecret("secret-value", KEY);
    const parts = envelope.split(":");
    parts[2] = Buffer.from("tampered").toString("base64");
    expect(() => decryptSecret(parts.join(":"), KEY)).toThrow();
  });

  it("rejects invalid key material", () => {
    expect(() => parseNotificationEncryptionKey("too-short")).toThrow(
      /NOTIFICATION_ENCRYPTION_KEY/,
    );
  });
});
