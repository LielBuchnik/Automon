import { auditLogs, type Database } from "@automon/database";
import { redactSensitiveData } from "../ops/redact.js";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const FORBIDDEN_META_KEYS =
  /^(password|passwd|secret|token|api[_-]?key|authorization|signingSecret|configurationEncrypted|fullKey|encrypted)$/i;

function scrub(value: unknown): unknown {
  const redacted = redactSensitiveData(value);
  if (redacted && typeof redacted === "object" && !Array.isArray(redacted)) {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(redacted as Record<string, unknown>)) {
      if (FORBIDDEN_META_KEYS.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = scrub(child);
      }
    }
    return out;
  }
  return redacted;
}

export async function writeAuditLog(
  db: Db | Tx,
  args: {
    organizationId: string;
    actorUserId: string | null;
    action: string;
    resourceType: string;
    resourceId: string | null;
    metadata?: Record<string, unknown>;
    requestId?: string | null;
    ip?: string | null;
    userAgent?: string | null;
    createdAt?: Date;
  },
) {
  const metadata = scrub({
    ...(args.metadata ?? {}),
    ...(args.requestId ? { requestId: args.requestId } : {}),
    ...(args.ip ? { ip: args.ip } : {}),
    ...(args.userAgent ? { userAgent: args.userAgent } : {}),
  }) as Record<string, unknown>;

  await db.insert(auditLogs).values({
    organizationId: args.organizationId,
    actorUserId: args.actorUserId,
    action: args.action,
    resourceType: args.resourceType,
    resourceId: args.resourceId,
    metadata,
    createdAt: args.createdAt ?? new Date(),
  });
}
