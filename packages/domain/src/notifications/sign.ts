import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * HMAC-SHA256(secret, `${timestamp}.${rawBody}`) → `v1=<hex>`
 */
export function signWebhookPayload(secret: string, timestamp: string, rawBody: string): string {
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  return `v1=${digest}`;
}

export function verifyWebhookSignature(args: {
  secret: string;
  timestamp: string;
  rawBody: string;
  signatureHeader: string;
}): boolean {
  const expected = signWebhookPayload(args.secret, args.timestamp, args.rawBody);
  const provided = args.signatureHeader.trim();
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function buildWebhookHeaders(args: {
  eventType: string;
  deliveryId: string;
  timestamp: string;
  signature: string;
}): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-AutoMon-Event": args.eventType,
    "X-AutoMon-Delivery": args.deliveryId,
    "X-AutoMon-Timestamp": args.timestamp,
    "X-AutoMon-Signature": args.signature,
  };
}
