import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { canManageOrganization } from "@automon/auth";
import type { CreateWebhookChannelInput, UpdateWebhookChannelInput } from "@automon/contracts";
import { notificationChannels, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { badRequest, forbidden, notFound } from "../errors.js";
import { encryptWebhookConfig, decryptWebhookConfig } from "./encrypt.js";
import { assertSafeWebhookUrl } from "./ssrf.js";
import { sendSignedWebhook } from "./webhook-http.js";
import type { WebhookPayloadV1 } from "./events.js";

type Db = Database["db"];

function assertAdmin(actor: Actor) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");
}

function publicChannel(row: typeof notificationChannels.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    enabled: row.enabled,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastTestedAt: row.lastTestedAt?.toISOString() ?? null,
    lastTestStatus: row.lastTestStatus,
    // Never include configurationEncrypted or signing secret.
  };
}

export async function listNotificationChannels(db: Db, actor: Actor) {
  assertAdmin(actor);
  const rows = await db.query.notificationChannels.findMany({
    where: and(
      eq(notificationChannels.organizationId, actor.organizationId),
      isNull(notificationChannels.deletedAt),
    ),
    orderBy: [desc(notificationChannels.createdAt)],
  });
  return rows.map(publicChannel);
}

export async function createWebhookChannel(
  db: Db,
  actor: Actor,
  input: CreateWebhookChannelInput,
  env: {
    encryptionKey: string;
    nodeEnv: string;
    allowPrivate: boolean;
    defaultTimeoutMs: number;
  },
) {
  assertAdmin(actor);
  assertSafeWebhookUrl(input.url, {
    nodeEnv: env.nodeEnv,
    allowPrivate: env.allowPrivate,
  });

  const signingSecret = input.signingSecret?.trim() || randomBytes(32).toString("hex");
  const encrypted = encryptWebhookConfig(
    {
      url: input.url,
      signingSecret,
      headers: input.headers,
      timeoutMs: input.timeoutMs ?? env.defaultTimeoutMs,
    },
    env.encryptionKey,
  );

  const [created] = await db
    .insert(notificationChannels)
    .values({
      organizationId: actor.organizationId,
      type: "webhook",
      name: input.name.trim(),
      enabled: input.enabled,
      configurationEncrypted: encrypted,
      createdBy: actor.userId,
    })
    .returning();

  if (!created) throw badRequest("Failed to create channel");

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "notification_channel.created",
    resourceType: "notification_channel",
    resourceId: created.id,
    metadata: { name: created.name, type: "webhook", urlHost: new URL(input.url).host },
  });

  return {
    channel: publicChannel(created),
    signingSecret, // shown once
  };
}

export async function updateWebhookChannel(
  db: Db,
  actor: Actor,
  channelId: string,
  input: UpdateWebhookChannelInput,
  env: {
    encryptionKey: string;
    nodeEnv: string;
    allowPrivate: boolean;
    defaultTimeoutMs: number;
  },
) {
  assertAdmin(actor);
  const existing = await db.query.notificationChannels.findFirst({
    where: and(
      eq(notificationChannels.id, channelId),
      eq(notificationChannels.organizationId, actor.organizationId),
      isNull(notificationChannels.deletedAt),
    ),
  });
  if (!existing) throw notFound("Channel not found");

  const current = decryptWebhookConfig(existing.configurationEncrypted, env.encryptionKey);
  const nextUrl = input.url ?? current.url;
  assertSafeWebhookUrl(nextUrl, {
    nodeEnv: env.nodeEnv,
    allowPrivate: env.allowPrivate,
  });

  const encrypted = encryptWebhookConfig(
    {
      url: nextUrl,
      signingSecret: input.signingSecret?.trim() || current.signingSecret,
      headers: input.headers ?? current.headers,
      timeoutMs: input.timeoutMs ?? current.timeoutMs ?? env.defaultTimeoutMs,
    },
    env.encryptionKey,
  );

  const [updated] = await db
    .update(notificationChannels)
    .set({
      name: input.name?.trim() ?? existing.name,
      enabled: input.enabled ?? existing.enabled,
      configurationEncrypted: encrypted,
      updatedAt: new Date(),
    })
    .where(eq(notificationChannels.id, existing.id))
    .returning();

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action:
      input.enabled === false ? "notification_channel.disabled" : "notification_channel.updated",
    resourceType: "notification_channel",
    resourceId: existing.id,
    metadata: {
      name: updated?.name,
      enabled: updated?.enabled,
      secretRotated: Boolean(input.signingSecret),
    },
  });

  return publicChannel(updated!);
}

export async function deleteWebhookChannel(db: Db, actor: Actor, channelId: string) {
  assertAdmin(actor);
  const existing = await db.query.notificationChannels.findFirst({
    where: and(
      eq(notificationChannels.id, channelId),
      eq(notificationChannels.organizationId, actor.organizationId),
      isNull(notificationChannels.deletedAt),
    ),
  });
  if (!existing) throw notFound("Channel not found");

  await db
    .update(notificationChannels)
    .set({ deletedAt: new Date(), enabled: false, updatedAt: new Date() })
    .where(eq(notificationChannels.id, existing.id));

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "notification_channel.deleted",
    resourceType: "notification_channel",
    resourceId: existing.id,
    metadata: { name: existing.name },
  });
}

export async function testWebhookChannel(
  db: Db,
  actor: Actor,
  channelId: string,
  env: {
    encryptionKey: string;
    nodeEnv: string;
    allowPrivate: boolean;
    defaultTimeoutMs: number;
    organizationName: string;
  },
) {
  assertAdmin(actor);
  const channel = await db.query.notificationChannels.findFirst({
    where: and(
      eq(notificationChannels.id, channelId),
      eq(notificationChannels.organizationId, actor.organizationId),
      isNull(notificationChannels.deletedAt),
    ),
  });
  if (!channel) throw notFound("Channel not found");

  const config = decryptWebhookConfig(channel.configurationEncrypted, env.encryptionKey);
  const deliveryId = randomUUID();
  const payload: WebhookPayloadV1 = {
    version: 1,
    eventId: deliveryId,
    eventType: "channel.test",
    occurredAt: new Date().toISOString(),
    organization: { id: actor.organizationId, name: env.organizationName },
    automation: null,
    environment: null,
    health: null,
    incident: null,
    run: null,
    metadata: { test: true },
  };
  const rawBody = JSON.stringify(payload);
  const result = await sendSignedWebhook({
    url: config.url,
    signingSecret: config.signingSecret,
    customHeaders: config.headers,
    timeoutMs: config.timeoutMs ?? env.defaultTimeoutMs,
    eventType: "channel.test",
    deliveryId,
    rawBody,
    nodeEnv: env.nodeEnv,
    allowPrivate: env.allowPrivate,
  });

  const { notificationDeliveries } = await import("@automon/database");
  await db.insert(notificationDeliveries).values({
    organizationId: actor.organizationId,
    outboxEventId: null,
    channelId: channel.id,
    alertRuleId: null,
    deliveryType: "webhook",
    status: result.ok ? "delivered" : "failed",
    attemptCount: 1,
    lastAttemptAt: new Date(),
    deliveredAt: result.ok ? new Date() : null,
    responseStatus: result.responseStatus,
    responseExcerpt: result.responseExcerpt,
    lastError: result.error,
    idempotencyKey: `channel-test:${channel.id}:${deliveryId}`,
    payload: { eventType: "channel.test", test: true },
  });

  await db
    .update(notificationChannels)
    .set({
      lastTestedAt: new Date(),
      lastTestStatus: result.ok ? "success" : "failed",
      updatedAt: new Date(),
    })
    .where(eq(notificationChannels.id, channel.id));

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "notification_channel.test_sent",
    resourceType: "notification_channel",
    resourceId: channel.id,
    metadata: { ok: result.ok, responseStatus: result.responseStatus },
  });

  return { ok: result.ok, responseStatus: result.responseStatus, error: result.error };
}
