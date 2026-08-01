import { eq } from "drizzle-orm";
import { notificationDeliveries, outboxEvents, type Database } from "@automon/database";

type Db = Database["db"];

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export type DeliverNotificationResult = {
  deliveryId: string;
  status: "pending" | "delivered" | "failed" | "already_delivered";
  duplicate: boolean;
};

/**
 * Idempotent test/log notification transport.
 * Unique idempotency_key prevents duplicate logical deliveries.
 */
export async function deliverNotificationFromOutbox(
  db: Db,
  args: {
    outboxEventId: string;
    forceFail?: boolean;
  },
): Promise<DeliverNotificationResult> {
  const event = await db.query.outboxEvents.findFirst({
    where: eq(outboxEvents.id, args.outboxEventId),
  });
  if (!event) {
    throw new Error("Outbox event not found");
  }

  const idempotencyKey = `notify:${event.idempotencyKey}`;
  const existing = await db.query.notificationDeliveries.findFirst({
    where: eq(notificationDeliveries.idempotencyKey, idempotencyKey),
  });
  if (existing) {
    return {
      deliveryId: existing.id,
      status: existing.status === "delivered" ? "already_delivered" : existing.status,
      duplicate: true,
    };
  }

  const safePayload = {
    eventType: event.eventType,
    aggregateType: event.aggregateType,
    aggregateId: event.aggregateId,
    organizationId: event.organizationId,
    // Intentionally omit raw report payloads / secrets.
  };

  try {
    const [created] = await db
      .insert(notificationDeliveries)
      .values({
        organizationId: event.organizationId,
        outboxEventId: event.id,
        deliveryType: "test_log",
        status: "pending",
        attemptCount: 1,
        lastAttemptAt: new Date(),
        idempotencyKey,
        payload: safePayload,
      })
      .returning();

    if (!created) {
      throw new Error("Failed to create notification delivery");
    }

    if (args.forceFail) {
      await db
        .update(notificationDeliveries)
        .set({
          status: "failed",
          lastError: "Forced test failure",
          updatedAt: new Date(),
        })
        .where(eq(notificationDeliveries.id, created.id));
      return { deliveryId: created.id, status: "failed", duplicate: false };
    }

    await db
      .update(notificationDeliveries)
      .set({
        status: "delivered",
        deliveredAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(notificationDeliveries.id, created.id));

    return { deliveryId: created.id, status: "delivered", duplicate: false };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await db.query.notificationDeliveries.findFirst({
        where: eq(notificationDeliveries.idempotencyKey, idempotencyKey),
      });
      if (raced) {
        return {
          deliveryId: raced.id,
          status: raced.status === "delivered" ? "already_delivered" : raced.status,
          duplicate: true,
        };
      }
    }
    throw error;
  }
}
