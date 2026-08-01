import { and, desc, eq, isNull } from "drizzle-orm";
import {
  alertRules,
  automationEnvironments,
  incidents,
  notificationChannels,
  notificationDeliveries,
  organizations,
  outboxEvents,
  runs,
  type Database,
} from "@automon/database";
import { getEnv } from "@automon/config";
import { decryptWebhookConfig } from "./encrypt.js";
import { mapOutboxToWebhookEventType, type WebhookPayloadV1 } from "./events.js";
import { deliveryIdempotencyKey, isInCooldown, ruleMatchesEvent } from "./match.js";
import { deliveryBackoffMs, MAX_DELIVERY_ATTEMPTS } from "./retry.js";
import { sendSignedWebhook } from "./webhook-http.js";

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
  deliveryIds: string[];
  matchedRules: number;
  status: "delivered" | "failed" | "pending" | "skipped" | "already_delivered";
  duplicate: boolean;
};

async function buildPayload(
  db: Db,
  event: typeof outboxEvents.$inferSelect,
  webhookEventType: string,
): Promise<WebhookPayloadV1> {
  const org = await db.query.organizations.findFirst({
    where: eq(organizations.id, event.organizationId),
  });
  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const automationEnvironmentId =
    typeof payload.automationEnvironmentId === "string" ? payload.automationEnvironmentId : null;
  const incidentId = typeof payload.incidentId === "string" ? payload.incidentId : null;
  const runId = typeof payload.runId === "string" ? payload.runId : null;

  let automation: WebhookPayloadV1["automation"] = null;
  let environment: WebhookPayloadV1["environment"] = null;
  let health: WebhookPayloadV1["health"] = null;
  let incident: WebhookPayloadV1["incident"] = null;
  let run: WebhookPayloadV1["run"] = null;

  if (automationEnvironmentId) {
    const ae = await db.query.automationEnvironments.findFirst({
      where: eq(automationEnvironments.id, automationEnvironmentId),
      with: { automation: true, environment: true },
    });
    if (ae) {
      automation = {
        id: ae.automation.id,
        name: ae.automation.name,
        slug: ae.automation.slug,
      };
      environment = {
        id: ae.environment.id,
        name: ae.environment.name,
        slug: ae.environment.slug,
      };
      health = {
        current: ae.currentHealth,
        previous: typeof payload.previousHealth === "string" ? payload.previousHealth : null,
      };
    }
  }

  if (incidentId) {
    const row = await db.query.incidents.findFirst({ where: eq(incidents.id, incidentId) });
    if (row) {
      incident = {
        id: row.id,
        type: row.incidentType,
        status: row.status,
        openedAt: row.openedAt.toISOString(),
      };
      if (!automationEnvironmentId) {
        const ae = await db.query.automationEnvironments.findFirst({
          where: eq(automationEnvironments.id, row.automationEnvironmentId),
          with: { automation: true, environment: true },
        });
        if (ae) {
          automation = {
            id: ae.automation.id,
            name: ae.automation.name,
            slug: ae.automation.slug,
          };
          environment = {
            id: ae.environment.id,
            name: ae.environment.name,
            slug: ae.environment.slug,
          };
        }
      }
    }
  }

  if (runId || event.aggregateType === "run") {
    const id = runId ?? event.aggregateId;
    const row = await db.query.runs.findFirst({ where: eq(runs.id, id) });
    if (row) {
      run = { id: row.id, status: row.status, severity: row.severity };
      if (!automation) {
        const ae = await db.query.automationEnvironments.findFirst({
          where: eq(automationEnvironments.id, row.automationEnvironmentId),
          with: { automation: true, environment: true },
        });
        if (ae) {
          automation = {
            id: ae.automation.id,
            name: ae.automation.name,
            slug: ae.automation.slug,
          };
          environment = {
            id: ae.environment.id,
            name: ae.environment.name,
            slug: ae.environment.slug,
          };
          health = { current: ae.currentHealth, previous: null };
        }
      }
    }
  }

  return {
    version: 1,
    eventId: event.id,
    eventType: webhookEventType,
    occurredAt: event.createdAt.toISOString(),
    organization: {
      id: event.organizationId,
      name: org?.name ?? "Organization",
    },
    automation,
    environment,
    health,
    incident,
    run,
    metadata: {
      aggregateType: event.aggregateType,
      aggregateId: event.aggregateId,
    },
  };
}

async function lastCooldownDelivery(
  db: Db,
  args: { alertRuleId: string; incidentId: string | null; eventType: string },
) {
  if (!args.incidentId) return null;
  const rows = await db.query.notificationDeliveries.findMany({
    where: and(
      eq(notificationDeliveries.alertRuleId, args.alertRuleId),
      eq(notificationDeliveries.status, "delivered"),
    ),
    orderBy: [desc(notificationDeliveries.deliveredAt)],
    limit: 20,
  });
  return (
    rows.find((row) => {
      const payload = row.payload as Record<string, unknown>;
      return (
        payload.incidentId === args.incidentId &&
        payload.eventType === args.eventType &&
        row.deliveredAt
      );
    }) ?? null
  );
}

/**
 * Match alert rules and deliver signed webhooks.
 * Idempotency: alert:<ruleId>:event:<outboxEventId>
 * run.received and unmapped events produce no delivery.
 */
export async function deliverNotificationFromOutbox(
  db: Db,
  args: {
    outboxEventId: string;
    forceFail?: boolean;
    encryptionKey?: string;
    nodeEnv?: string;
    allowPrivate?: boolean;
    defaultTimeoutMs?: number;
  },
): Promise<DeliverNotificationResult> {
  const event = await db.query.outboxEvents.findFirst({
    where: eq(outboxEvents.id, args.outboxEventId),
  });
  if (!event) {
    throw new Error("Outbox event not found");
  }

  const webhookEventType = mapOutboxToWebhookEventType(event.eventType);
  if (!webhookEventType || webhookEventType === "channel.test") {
    return { deliveryIds: [], matchedRules: 0, status: "skipped", duplicate: false };
  }

  const env = (() => {
    try {
      return getEnv();
    } catch {
      return null;
    }
  })();

  const encryptionKey = args.encryptionKey ?? env?.NOTIFICATION_ENCRYPTION_KEY;
  if (!encryptionKey) {
    throw new Error("NOTIFICATION_ENCRYPTION_KEY is required for webhook delivery");
  }
  const nodeEnv = args.nodeEnv ?? env?.NODE_ENV ?? "development";
  const allowPrivate = args.allowPrivate ?? env?.ALLOW_PRIVATE_WEBHOOK_URLS ?? false;
  const defaultTimeoutMs = args.defaultTimeoutMs ?? env?.WEBHOOK_DEFAULT_TIMEOUT_MS ?? 10_000;

  const payload = (event.payload ?? {}) as Record<string, unknown>;
  const contextEvent = {
    eventType: webhookEventType,
    automationId: typeof payload.automationId === "string" ? payload.automationId : null,
    automationEnvironmentId:
      typeof payload.automationEnvironmentId === "string" ? payload.automationEnvironmentId : null,
    environmentId: typeof payload.environmentId === "string" ? payload.environmentId : null,
    severity: typeof payload.severity === "string" ? payload.severity : null,
    incidentId: typeof payload.incidentId === "string" ? payload.incidentId : null,
  };

  // Enrich scope from run/incident when missing on payload.
  if (!contextEvent.automationEnvironmentId && event.aggregateType === "run") {
    const run = await db.query.runs.findFirst({ where: eq(runs.id, event.aggregateId) });
    if (run) {
      contextEvent.automationEnvironmentId = run.automationEnvironmentId;
      contextEvent.severity = run.severity;
      const ae = await db.query.automationEnvironments.findFirst({
        where: eq(automationEnvironments.id, run.automationEnvironmentId),
      });
      if (ae) {
        contextEvent.automationId = ae.automationId;
        contextEvent.environmentId = ae.environmentId;
      }
    }
  }
  if (!contextEvent.automationEnvironmentId && contextEvent.incidentId) {
    const incident = await db.query.incidents.findFirst({
      where: eq(incidents.id, contextEvent.incidentId),
    });
    if (incident) {
      contextEvent.automationEnvironmentId = incident.automationEnvironmentId;
      const ae = await db.query.automationEnvironments.findFirst({
        where: eq(automationEnvironments.id, incident.automationEnvironmentId),
      });
      if (ae) {
        contextEvent.automationId = ae.automationId;
        contextEvent.environmentId = ae.environmentId;
      }
    }
  }

  const rules = await db.query.alertRules.findMany({
    where: and(eq(alertRules.organizationId, event.organizationId), eq(alertRules.enabled, true)),
  });

  const now = new Date();
  const deliveryIds: string[] = [];
  let anyFailed = false;
  let anyPending = false;
  let anyDelivered = false;
  let duplicate = false;
  let retryableError: string | null = null;

  for (const rule of rules) {
    if (
      !ruleMatchesEvent(
        {
          id: rule.id,
          enabled: rule.enabled,
          eventTypes: rule.eventTypes,
          automationEnvironmentId: rule.automationEnvironmentId,
          automationId: rule.automationId,
          environmentFilter: rule.environmentFilter,
          severityFilter: rule.severityFilter,
          sendRecovery: rule.sendRecovery,
          cooldownSeconds: rule.cooldownSeconds,
        },
        contextEvent,
      )
    ) {
      continue;
    }

    const channel = await db.query.notificationChannels.findFirst({
      where: and(
        eq(notificationChannels.id, rule.channelId),
        eq(notificationChannels.organizationId, event.organizationId),
        isNull(notificationChannels.deletedAt),
        eq(notificationChannels.enabled, true),
      ),
    });
    if (!channel) continue;

    // Idempotency for the same outbox event must win over cooldown.
    const idempotencyKey = deliveryIdempotencyKey(rule.id, event.id);
    let delivery = await db.query.notificationDeliveries.findFirst({
      where: eq(notificationDeliveries.idempotencyKey, idempotencyKey),
    });

    if (delivery?.status === "delivered") {
      deliveryIds.push(delivery.id);
      anyDelivered = true;
      duplicate = true;
      continue;
    }

    const last = await lastCooldownDelivery(db, {
      alertRuleId: rule.id,
      incidentId: contextEvent.incidentId,
      eventType: webhookEventType,
    });
    if (
      !delivery &&
      isInCooldown({
        lastDeliveredAt: last?.deliveredAt ?? null,
        cooldownSeconds: rule.cooldownSeconds,
        now,
      })
    ) {
      continue;
    }

    const webhookPayload = await buildPayload(db, event, webhookEventType);
    const rawBody = JSON.stringify(webhookPayload);
    const safeStoredPayload = {
      eventType: webhookEventType,
      incidentId: contextEvent.incidentId,
      automationEnvironmentId: contextEvent.automationEnvironmentId,
    };

    if (!delivery) {
      try {
        const [created] = await db
          .insert(notificationDeliveries)
          .values({
            organizationId: event.organizationId,
            outboxEventId: event.id,
            channelId: channel.id,
            alertRuleId: rule.id,
            deliveryType: "webhook",
            status: "pending",
            attemptCount: 0,
            idempotencyKey,
            payload: safeStoredPayload,
          })
          .returning();
        delivery = created!;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        delivery = await db.query.notificationDeliveries.findFirst({
          where: eq(notificationDeliveries.idempotencyKey, idempotencyKey),
        });
        duplicate = true;
        if (!delivery) throw error;
        if (delivery.status === "delivered") {
          deliveryIds.push(delivery.id);
          anyDelivered = true;
          continue;
        }
      }
    }

    if (delivery.attemptCount >= MAX_DELIVERY_ATTEMPTS && delivery.status === "failed") {
      deliveryIds.push(delivery.id);
      anyFailed = true;
      continue;
    }

    const config = decryptWebhookConfig(channel.configurationEncrypted, encryptionKey);
    const result = args.forceFail
      ? {
          ok: false,
          retryable: true,
          responseStatus: null,
          responseExcerpt: null,
          error: "Forced test failure",
        }
      : await sendSignedWebhook({
          url: config.url,
          signingSecret: config.signingSecret,
          customHeaders: config.headers,
          timeoutMs: config.timeoutMs ?? defaultTimeoutMs,
          eventType: webhookEventType,
          deliveryId: delivery.id,
          rawBody,
          nodeEnv,
          allowPrivate,
        });

    const attemptCount = delivery.attemptCount + 1;
    if (result.ok) {
      await db
        .update(notificationDeliveries)
        .set({
          status: "delivered",
          attemptCount,
          lastAttemptAt: now,
          deliveredAt: now,
          responseStatus: result.responseStatus,
          responseExcerpt: result.responseExcerpt,
          lastError: null,
          nextAttemptAt: null,
          updatedAt: now,
        })
        .where(eq(notificationDeliveries.id, delivery.id));
      anyDelivered = true;
    } else if (result.retryable && attemptCount < MAX_DELIVERY_ATTEMPTS) {
      await db
        .update(notificationDeliveries)
        .set({
          status: "pending",
          attemptCount,
          lastAttemptAt: now,
          responseStatus: result.responseStatus,
          responseExcerpt: result.responseExcerpt,
          lastError: result.error,
          nextAttemptAt: new Date(now.getTime() + deliveryBackoffMs(attemptCount)),
          updatedAt: now,
        })
        .where(eq(notificationDeliveries.id, delivery.id));
      anyPending = true;
      retryableError = result.error ?? "Webhook delivery retryable failure";
    } else {
      await db
        .update(notificationDeliveries)
        .set({
          status: "failed",
          attemptCount,
          lastAttemptAt: now,
          responseStatus: result.responseStatus,
          responseExcerpt: result.responseExcerpt,
          lastError: result.error,
          nextAttemptAt: null,
          updatedAt: now,
        })
        .where(eq(notificationDeliveries.id, delivery.id));
      anyFailed = true;
    }

    deliveryIds.push(delivery.id);
  }

  if (deliveryIds.length === 0) {
    return { deliveryIds: [], matchedRules: 0, status: "skipped", duplicate: false };
  }

  // Retry the job only when nothing was delivered and at least one attempt is pending.
  // Successful deliveries for other rules must not be blocked by a single bad channel.
  if (retryableError && !anyDelivered) {
    throw new Error(retryableError);
  }

  return {
    deliveryIds,
    matchedRules: deliveryIds.length,
    status: anyPending
      ? "pending"
      : anyFailed && !anyDelivered
        ? "failed"
        : duplicate && anyDelivered
          ? "already_delivered"
          : "delivered",
    duplicate,
  };
}
