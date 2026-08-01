export const WEBHOOK_EVENT_TYPES = [
  "run.warning",
  "run.failure",
  "incident.opened",
  "incident.acknowledged",
  "incident.resolved",
  "reporting.recovered",
  "reporting.resumed",
  "reporting.resumed_but_failed",
  "channel.test",
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];
