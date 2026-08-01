import { eq, sql } from "drizzle-orm";
import { outboxEvents, type Database } from "@automon/database";

type Db = Database["db"];

export type OutboxEnqueueFn = (args: {
  eventId: string;
  eventType: string;
  organizationId: string;
  aggregateType: string;
  aggregateId: string;
  payload: Record<string, unknown>;
  idempotencyKey: string;
}) => Promise<void>;

export type OutboxDispatchStats = {
  claimed: number;
  published: number;
  failed: number;
};

export function routeOutboxEvent(eventType: string): {
  queue: "notifications" | "monitoring";
  jobName: string;
} {
  if (
    eventType.startsWith("incident.") ||
    eventType.startsWith("reporting.") ||
    eventType.startsWith("run.") ||
    eventType.startsWith("health.") ||
    eventType.startsWith("automation.")
  ) {
    return { queue: "notifications", jobName: "notifications.deliver" };
  }
  return { queue: "monitoring", jobName: "monitoring.evaluate" };
}

function rowsOf<T extends Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  return ((result as { rows?: T[] }).rows ?? []) as T[];
}

/**
 * At-least-once publication: claim with SKIP LOCKED, release locks, enqueue,
 * then mark published_at only after enqueue succeeds. Downstream must be idempotent.
 */
export async function dispatchOutboxBatch(
  db: Db,
  enqueue: OutboxEnqueueFn,
  options: { batchSize?: number } = {},
): Promise<OutboxDispatchStats> {
  const batchSize = Math.min(Math.max(options.batchSize ?? 50, 1), 500);
  const stats: OutboxDispatchStats = { claimed: 0, published: 0, failed: 0 };

  const ids = await db.transaction(async (tx) => {
    const claimed = await tx.execute(sql`
      select id
      from outbox_events
      where published_at is null
      order by created_at asc
      limit ${batchSize}
      for update skip locked
    `);
    return rowsOf<{ id: string }>(claimed).map((row) => String(row.id));
  });

  stats.claimed = ids.length;

  for (const id of ids) {
    const [event] = await db.select().from(outboxEvents).where(eq(outboxEvents.id, id));
    if (!event || event.publishedAt) {
      continue;
    }

    try {
      await enqueue({
        eventId: event.id,
        eventType: event.eventType,
        organizationId: event.organizationId,
        aggregateType: event.aggregateType,
        aggregateId: event.aggregateId,
        payload: event.payload ?? {},
        idempotencyKey: event.idempotencyKey,
      });
      await db
        .update(outboxEvents)
        .set({
          publishedAt: new Date(),
          lastError: null,
          attemptCount: event.attemptCount + 1,
        })
        .where(eq(outboxEvents.id, event.id));
      stats.published += 1;
    } catch (error) {
      await db
        .update(outboxEvents)
        .set({
          attemptCount: event.attemptCount + 1,
          lastError: error instanceof Error ? error.message : "enqueue failed",
        })
        .where(eq(outboxEvents.id, event.id));
      stats.failed += 1;
    }
  }

  return stats;
}
