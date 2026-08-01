export { WEBHOOK_EVENT_TYPES, type WebhookEventType } from "@automon/contracts";
import type { WebhookEventType } from "@automon/contracts";
import { WEBHOOK_EVENT_TYPES } from "@automon/contracts";

const RECOVERY_EVENTS = new Set<string>([
  "incident.resolved",
  "reporting.recovered",
  "reporting.resumed",
  "reporting.resumed_but_failed",
]);

/** Map outbox event types onto deliverable webhook event types. */
export function mapOutboxToWebhookEventType(outboxEventType: string): WebhookEventType | null {
  if ((WEBHOOK_EVENT_TYPES as readonly string[]).includes(outboxEventType)) {
    return outboxEventType as WebhookEventType;
  }
  return null;
}

export function isRecoveryEvent(eventType: string): boolean {
  return RECOVERY_EVENTS.has(eventType);
}

export type WebhookPayloadV1 = {
  version: 1;
  eventId: string;
  eventType: string;
  occurredAt: string;
  organization: { id: string; name: string };
  automation: { id: string; name: string; slug: string } | null;
  environment: { id: string; name: string; slug: string } | null;
  health: { current: string | null; previous: string | null } | null;
  incident: {
    id: string;
    type: string;
    status: string;
    openedAt: string;
  } | null;
  run: { id: string; status: string; severity: string | null } | null;
  metadata: Record<string, unknown>;
};
