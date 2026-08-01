import { and, desc, eq, isNull } from "drizzle-orm";
import { canManageApiKeys, canViewAutomations } from "@automon/auth";
import type { CreateApiKeyInput } from "@automon/contracts";
import {
  apiKeys,
  auditLogs,
  automationEnvironments,
  automations,
  environments,
  type Database,
} from "@automon/database";
import { forbidden, notFound } from "../errors.js";
import type { Actor } from "../automations/service.js";
import { generateApiKeyMaterial, hashApiKeySecret } from "./crypto.js";

type Db = Database["db"];

export type CreatedApiKey = {
  id: string;
  keyId: string;
  name: string;
  fullKey: string;
  automationId: string;
  environmentId: string;
  automationEnvironmentId: string;
  expiresAt: string | null;
  createdAt: string;
};

export type ApiKeyListItem = {
  id: string;
  keyId: string;
  name: string;
  createdAt: string;
  expiresAt: string | null;
  revokedAt: string | null;
  lastUsedAt: string | null;
};

function assertCanManageKeys(actor: Actor) {
  if (!canManageApiKeys(actor.role)) {
    throw forbidden("Only admins can manage API keys");
  }
}

export async function createApiKey(
  db: Db,
  actor: Actor,
  input: CreateApiKeyInput,
  pepper: string,
): Promise<CreatedApiKey> {
  assertCanManageKeys(actor);

  const automation = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, input.automationSlug),
      isNull(automations.deletedAt),
    ),
  });
  if (!automation) {
    throw notFound("Automation not found");
  }

  const environment = await db.query.environments.findFirst({
    where: and(
      eq(environments.id, input.environmentId),
      eq(environments.organizationId, actor.organizationId),
    ),
  });
  if (!environment) {
    throw notFound("Environment not found");
  }

  const automationEnvironment = await db.query.automationEnvironments.findFirst({
    where: and(
      eq(automationEnvironments.organizationId, actor.organizationId),
      eq(automationEnvironments.automationId, automation.id),
      eq(automationEnvironments.environmentId, environment.id),
    ),
  });
  if (!automationEnvironment) {
    throw notFound("Automation environment configuration not found");
  }

  const material = generateApiKeyMaterial();
  const secretHash = hashApiKeySecret(pepper, material.keyId, material.secret);
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(apiKeys)
      .values({
        organizationId: actor.organizationId,
        keyId: material.keyId,
        secretHash,
        name: input.name.trim(),
        automationId: automation.id,
        environmentId: environment.id,
        automationEnvironmentId: automationEnvironment.id,
        permissions: ["reports:write"],
        createdBy: actor.userId,
        expiresAt,
      })
      .returning();

    if (!created) {
      throw notFound("Failed to create API key");
    }

    await tx.insert(auditLogs).values({
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: "api_key.created",
      resourceType: "api_key",
      resourceId: created.id,
      metadata: {
        keyId: created.keyId,
        name: created.name,
        automationId: automation.id,
        environmentId: environment.id,
        // Never include fullKey or secret.
      },
    });

    return {
      id: created.id,
      keyId: created.keyId,
      name: created.name,
      fullKey: material.token,
      automationId: automation.id,
      environmentId: environment.id,
      automationEnvironmentId: automationEnvironment.id,
      expiresAt: created.expiresAt?.toISOString() ?? null,
      createdAt: created.createdAt.toISOString(),
    };
  });
}

export async function listApiKeysForAutomation(
  db: Db,
  actor: Actor,
  automationSlug: string,
): Promise<ApiKeyListItem[]> {
  if (!canViewAutomations(actor.role)) {
    throw forbidden();
  }
  const automation = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, automationSlug),
      isNull(automations.deletedAt),
    ),
  });
  if (!automation) {
    throw notFound("Automation not found");
  }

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
  }));
}
