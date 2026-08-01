import { isRecoveryEvent } from "./events.js";

export type AlertRuleMatchInput = {
  id: string;
  enabled: boolean;
  eventTypes: string[];
  automationEnvironmentId: string | null;
  automationId: string | null;
  environmentFilter: string | null;
  severityFilter: string | null;
  sendRecovery: boolean;
  cooldownSeconds: number;
};

export type EventMatchContext = {
  eventType: string;
  automationId: string | null;
  automationEnvironmentId: string | null;
  environmentId: string | null;
  severity: string | null;
  incidentId: string | null;
};

/**
 * Cooldown policy (Phase 6):
 * - Suppresses repeated external notifications for the same rule + unresolved incident.
 * - Incident-open / failure / warning: deliver once per cooldown window.
 * - Recovery/resolution: deliver once when send_recovery is true (separate from open cooldown).
 * - Events during cooldown remain in delivery history only if a delivery row is created;
 *   Phase 6 skips creating external sends (no delivery row) when suppressed.
 */
export function ruleMatchesEvent(rule: AlertRuleMatchInput, event: EventMatchContext): boolean {
  if (!rule.enabled) return false;
  if (!rule.eventTypes.includes(event.eventType)) return false;

  if (isRecoveryEvent(event.eventType) && !rule.sendRecovery) {
    return false;
  }

  if (rule.automationEnvironmentId) {
    if (event.automationEnvironmentId !== rule.automationEnvironmentId) return false;
  } else if (rule.automationId) {
    if (event.automationId !== rule.automationId) return false;
  }

  if (rule.environmentFilter && event.environmentId !== rule.environmentFilter) {
    return false;
  }

  if (rule.severityFilter && event.severity && event.severity !== rule.severityFilter) {
    return false;
  }

  return true;
}

export function isInCooldown(args: {
  lastDeliveredAt: Date | null;
  cooldownSeconds: number;
  now: Date;
}): boolean {
  if (!args.lastDeliveredAt || args.cooldownSeconds <= 0) return false;
  const elapsed = args.now.getTime() - args.lastDeliveredAt.getTime();
  return elapsed < args.cooldownSeconds * 1000;
}

export function deliveryIdempotencyKey(alertRuleId: string, outboxEventId: string): string {
  return `alert:${alertRuleId}:event:${outboxEventId}`;
}
