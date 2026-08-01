import { and, count, desc, eq } from "drizzle-orm";
import { canManageOrganization } from "@automon/auth";
import type { ListDeliveriesQuery } from "@automon/contracts";
import { notificationDeliveries, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { forbidden, notFound } from "../errors.js";
import { deliverNotificationFromOutbox } from "./deliver.js";

type Db = Database["db"];

function assertAdmin(actor: Actor) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");
}

export async function listNotificationDeliveries(db: Db, actor: Actor, query: ListDeliveriesQuery) {
  assertAdmin(actor);
  const filters = [eq(notificationDeliveries.organizationId, actor.organizationId)];
  if (query.status) filters.push(eq(notificationDeliveries.status, query.status));
  if (query.channelId) filters.push(eq(notificationDeliveries.channelId, query.channelId));

  const [totalRow] = await db
    .select({ value: count() })
    .from(notificationDeliveries)
    .where(and(...filters));

  const rows = await db.query.notificationDeliveries.findMany({
    where: and(...filters),
    orderBy: [desc(notificationDeliveries.createdAt)],
    limit: query.pageSize,
    offset: (query.page - 1) * query.pageSize,
    with: {
      channel: true,
      alertRule: true,
      outboxEvent: true,
    },
  });

  return {
    items: rows.map((row) => ({
      id: row.id,
      eventType:
        (row.payload as { eventType?: string }).eventType ??
        row.outboxEvent?.eventType ??
        "unknown",
      channelName: row.channel?.name ?? null,
      channelId: row.channelId,
      alertRuleName: row.alertRule?.name ?? null,
      status: row.status,
      attemptCount: row.attemptCount,
      createdAt: row.createdAt.toISOString(),
      lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
      deliveredAt: row.deliveredAt?.toISOString() ?? null,
      responseStatus: row.responseStatus,
      lastError: row.lastError,
      outboxEventId: row.outboxEventId,
      incidentId: (row.payload as { incidentId?: string }).incidentId ?? null,
    })),
    total: totalRow?.value ?? 0,
    page: query.page,
    pageSize: query.pageSize,
  };
}

export async function retryNotificationDelivery(
  db: Db,
  actor: Actor,
  deliveryId: string,
  env: {
    encryptionKey: string;
    nodeEnv: string;
    allowPrivate: boolean;
    defaultTimeoutMs: number;
  },
) {
  assertAdmin(actor);
  const delivery = await db.query.notificationDeliveries.findFirst({
    where: and(
      eq(notificationDeliveries.id, deliveryId),
      eq(notificationDeliveries.organizationId, actor.organizationId),
    ),
  });
  if (!delivery) throw notFound("Delivery not found");
  if (!delivery.outboxEventId) {
    throw forbidden("Test deliveries cannot be retried via this action");
  }

  await db
    .update(notificationDeliveries)
    .set({
      status: "pending",
      nextAttemptAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(notificationDeliveries.id, delivery.id));

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "notification.manual_retry",
    resourceType: "notification_delivery",
    resourceId: delivery.id,
    metadata: { outboxEventId: delivery.outboxEventId },
  });

  return deliverNotificationFromOutbox(db, {
    outboxEventId: delivery.outboxEventId,
    encryptionKey: env.encryptionKey,
    nodeEnv: env.nodeEnv,
    allowPrivate: env.allowPrivate,
    defaultTimeoutMs: env.defaultTimeoutMs,
  });
}
