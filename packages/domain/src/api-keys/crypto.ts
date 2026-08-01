import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const TOKEN_PREFIX = "am_live";
const KEY_ID_BYTES = 16;
const SECRET_BYTES = 32;

export type ParsedApiKeyToken = {
  keyId: string;
  secret: string;
};

export function generateApiKeyMaterial(): {
  keyId: string;
  secret: string;
  token: string;
} {
  // Hex avoids `_` inside keyId/secret so `am_live_<keyId>_<secret>` parses unambiguously.
  const keyId = randomBytes(KEY_ID_BYTES).toString("hex");
  const secret = randomBytes(SECRET_BYTES).toString("hex");
  return {
    keyId,
    secret,
    token: `${TOKEN_PREFIX}_${keyId}_${secret}`,
  };
}

export function parseApiKeyToken(token: string): ParsedApiKeyToken | null {
  const trimmed = token.trim();
  const match = /^am_live_([a-f0-9]{32})_([a-f0-9]{64})$/i.exec(trimmed);
  if (!match) {
    return null;
  }
  return { keyId: match[1]!.toLowerCase(), secret: match[2]!.toLowerCase() };
}

export function hashApiKeySecret(pepper: string, keyId: string, secret: string): string {
  return createHmac("sha256", pepper).update(`${keyId}:${secret}`).digest("hex");
}

export function verifyApiKeySecret(
  pepper: string,
  keyId: string,
  secret: string,
  expectedHash: string,
): boolean {
  const actual = hashApiKeySecret(pepper, keyId, secret);
  const actualBuf = Buffer.from(actual, "utf8");
  const expectedBuf = Buffer.from(expectedHash, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function outboxIdempotencyKey(runId: string, eventType: string): string {
  return `run:${runId}:${eventType}`;
}
