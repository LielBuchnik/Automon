import { and, desc, eq, isNull } from "drizzle-orm";
import { canManageApiKeys, canViewAutomations } from "@automon/auth";
import type { RotateApiKeyInput } from "@automon/contracts";
import { apiKeys, automations, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { forbidden, notFound } from "../errors.js";
import { generateApiKeyMaterial, hashApiKeySecret } from "./crypto.js";

type Db = Database["db"];

const OVERLAP_MS: Record<RotateApiKeyInput["overlap"], number | null> = {
  none: 0,
  "15m": 15 * 60 * 1000,
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
};

export function overlapEndsAt(
  overlap: RotateApiKeyInput["overlap"],
  now = new Date(),
): Date | null {
  const ms = OVERLAP_MS[overlap];
  if (ms === null) return null;
  if (ms === 0) return now;
  return new Date(now.getTime() + ms);
}

export function isApiKeyValidAt(args: {
  revokedAt: Date | null;
  expiresAt: Date | null;
  replacedByKeyId: string | null;
  rotationOverlapEndsAt: Date | null;
  now: Date;
}): boolean {
  if (args.revokedAt) return false;
  if (args.expiresAt && args.expiresAt.getTime() <= args.now.getTime()) return false;
  if (
    args.replacedByKeyId &&
    args.rotationOverlapEndsAt &&
    args.rotationOverlapEndsAt.getTime() <= args.now.getTime()
  ) {
    return false;
  }
  return true;
}

export async function rotateApiKey(
  db: Db,
  actor: Actor,
  keyId: string,
  input: RotateApiKeyInput,
  pepper: string,
) {
  if (!canManageApiKeys(actor.role)) throw forbidden("Only admins can rotate API keys");

  const existing = await db.query.apiKeys.findFirst({
    where: and(eq(apiKeys.id, keyId), eq(apiKeys.organizationId, actor.organizationId)),
  });
  if (!existing) throw notFound("API key not found");
  if (existing.revokedAt) throw forbidden("Cannot rotate a revoked key");

  const material = generateApiKeyMaterial();
  const secretHash = hashApiKeySecret(pepper, material.keyId, material.secret);
  const now = new Date();
  const overlapEnd = overlapEndsAt(input.overlap, now);

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(apiKeys)
      .values({
        organizationId: actor.organizationId,
        keyId: material.keyId,
        secretHash,
        name: `${existing.name} (rotated)`,
        automationId: existing.automationId,
        environmentId: existing.environmentId,
        automationEnvironmentId: existing.automationEnvironmentId,
        permissions: existing.permissions,
        createdBy: actor.userId,
        expiresAt: existing.expiresAt,
      })
      .returning();

    if (!created) throw notFound("Failed to rotate API key");

    await tx
      .update(apiKeys)
      .set({
        replacedByKeyId: created.keyId,
        rotationOverlapEndsAt: overlapEnd,
      })
      .where(eq(apiKeys.id, existing.id));

    await writeAuditLog(tx, {
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: "api_key.rotated",
      resourceType: "api_key",
      resourceId: existing.id,
      metadata: {
        oldKeyId: existing.keyId,
        newKeyId: created.keyId,
        overlap: input.overlap,
        overlapEndsAt: overlapEnd?.toISOString() ?? null,
      },
    });

    return {
      id: created.id,
      keyId: created.keyId,
      name: created.name,
      fullKey: material.token,
      overlapEndsAt: overlapEnd?.toISOString() ?? null,
      previousKeyId: existing.id,
    };
  });
}

export async function revokeApiKey(db: Db, actor: Actor, keyId: string) {
  if (!canManageApiKeys(actor.role)) throw forbidden("Only admins can revoke API keys");

  const existing = await db.query.apiKeys.findFirst({
    where: and(eq(apiKeys.id, keyId), eq(apiKeys.organizationId, actor.organizationId)),
  });
  if (!existing) throw notFound("API key not found");
  if (existing.revokedAt) return { id: existing.id, alreadyRevoked: true };

  const now = new Date();
  await db
    .update(apiKeys)
    .set({ revokedAt: now, rotationOverlapEndsAt: now })
    .where(eq(apiKeys.id, existing.id));

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "api_key.revoked",
    resourceType: "api_key",
    resourceId: existing.id,
    metadata: { keyId: existing.keyId, name: existing.name },
  });

  return { id: existing.id, alreadyRevoked: false };
}

export async function listOrganizationApiKeys(db: Db, actor: Actor) {
  if (!canViewAutomations(actor.role)) throw forbidden();
  const rows = await db.query.apiKeys.findMany({
    where: eq(apiKeys.organizationId, actor.organizationId),
    orderBy: [desc(apiKeys.createdAt)],
    with: {
      automation: true,
      environment: true,
      createdByUser: true,
    },
  });

  return rows.map((row) => ({
    id: row.id,
    keyId: row.keyId,
    name: row.name,
    automationName: row.automation.name,
    automationSlug: row.automation.slug,
    environmentName: row.environment.name,
    createdByName: row.createdByUser?.name ?? null,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    replacedByKeyId: row.replacedByKeyId,
    rotationOverlapEndsAt: row.rotationOverlapEndsAt?.toISOString() ?? null,
    status: row.revokedAt ? "revoked" : row.replacedByKeyId ? "replaced" : "active",
  }));
}

export async function listApiKeysForAutomationReadable(
  db: Db,
  actor: Actor,
  automationSlug: string,
) {
  if (!canViewAutomations(actor.role)) throw forbidden();
  const automation = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, automationSlug),
      isNull(automations.deletedAt),
    ),
  });
  if (!automation) throw notFound("Automation not found");

  const rows = await db.query.apiKeys.findMany({
    where: and(
      eq(apiKeys.organizationId, actor.organizationId),
      eq(apiKeys.automationId, automation.id),
    ),
    orderBy: [desc(apiKeys.createdAt)],
  });

  return rows.map((row) => ({
    id: row.id,
    keyId: row.keyId,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    replacedByKeyId: row.replacedByKeyId,
    rotationOverlapEndsAt: row.rotationOverlapEndsAt?.toISOString() ?? null,
  }));
}
