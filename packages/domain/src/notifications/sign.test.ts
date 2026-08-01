import { describe, expect, it } from "vitest";
import { signWebhookPayload, verifyWebhookSignature } from "./sign.js";

describe("webhook signing", () => {
  it("signs and verifies with the raw body", () => {
    const secret = "test-signing-secret-32chars!!!!!!";
    const timestamp = "1722513600";
    const rawBody = JSON.stringify({ version: 1, eventType: "channel.test" });
    const signature = signWebhookPayload(secret, timestamp, rawBody);
    expect(signature.startsWith("v1=")).toBe(true);
    expect(verifyWebhookSignature({ secret, timestamp, rawBody, signatureHeader: signature })).toBe(
      true,
    );
  });

  it("rejects altered bodies", () => {
    const secret = "test-signing-secret-32chars!!!!!!";
    const timestamp = "1722513600";
    const rawBody = '{"ok":true}';
    const signature = signWebhookPayload(secret, timestamp, rawBody);
    expect(
      verifyWebhookSignature({
        secret,
        timestamp,
        rawBody: '{"ok":false}',
        signatureHeader: signature,
      }),
    ).toBe(false);
  });
});
