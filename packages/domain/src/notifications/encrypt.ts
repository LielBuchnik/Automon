import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const VERSION = 1;
const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const KEY_LENGTH = 32;

export function parseNotificationEncryptionKey(raw: string): Buffer {
  const trimmed = raw.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  try {
    const decoded = Buffer.from(trimmed, "base64");
    if (decoded.length === KEY_LENGTH) return decoded;
  } catch {
    // fall through
  }
  const asUtf8 = Buffer.from(trimmed, "utf8");
  if (asUtf8.length === KEY_LENGTH) return asUtf8;
  throw new Error("NOTIFICATION_ENCRYPTION_KEY must be 32 bytes (64 hex chars or base64)");
}

/**
 * Versioned envelope: v1:<iv_b64>:<ciphertext_b64>:<tag_b64>
 * Never log plaintext configuration or keys.
 */
export function encryptSecret(plaintext: string, keyMaterial: string): string {
  const key = parseNotificationEncryptionKey(keyMaterial);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v${VERSION}:${iv.toString("base64")}:${ciphertext.toString("base64")}:${tag.toString("base64")}`;
}

export function decryptSecret(envelope: string, keyMaterial: string): string {
  const key = parseNotificationEncryptionKey(keyMaterial);
  const parts = envelope.split(":");
  if (parts.length !== 4 || parts[0] !== `v${VERSION}`) {
    throw new Error("Unsupported encrypted envelope");
  }
  const iv = Buffer.from(parts[1]!, "base64");
  const ciphertext = Buffer.from(parts[2]!, "base64");
  const tag = Buffer.from(parts[3]!, "base64");
  if (iv.length !== IV_LENGTH || tag.length !== TAG_LENGTH) {
    throw new Error("Invalid encrypted envelope");
  }
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString("utf8");
}

export type WebhookChannelConfig = {
  url: string;
  signingSecret: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
};

export function encryptWebhookConfig(config: WebhookChannelConfig, keyMaterial: string): string {
  return encryptSecret(JSON.stringify(config), keyMaterial);
}

export function decryptWebhookConfig(envelope: string, keyMaterial: string): WebhookChannelConfig {
  const parsed = JSON.parse(decryptSecret(envelope, keyMaterial)) as WebhookChannelConfig;
  if (!parsed?.url || !parsed?.signingSecret) {
    throw new Error("Invalid webhook configuration");
  }
  return parsed;
}
