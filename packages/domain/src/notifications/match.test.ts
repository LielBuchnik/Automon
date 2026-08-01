import { describe, expect, it } from "vitest";
import {
  deliveryIdempotencyKey,
  isInCooldown,
  ruleMatchesEvent,
  type AlertRuleMatchInput,
} from "./match.js";

const baseRule: AlertRuleMatchInput = {
  id: "rule-1",
  enabled: true,
  eventTypes: ["incident.opened", "reporting.recovered"],
  automationEnvironmentId: null,
  automationId: null,
  environmentFilter: null,
  severityFilter: null,
  sendRecovery: true,
  cooldownSeconds: 3600,
};

describe("alert rule matching", () => {
  it("matches enabled org-wide rules by event type", () => {
    expect(
      ruleMatchesEvent(baseRule, {
        eventType: "incident.opened",
        automationId: "a1",
        automationEnvironmentId: "ae1",
        environmentId: "e1",
        severity: "high",
        incidentId: "i1",
      }),
    ).toBe(true);
  });

  it("rejects nonmatching event types and disabled rules", () => {
    expect(
      ruleMatchesEvent(baseRule, {
        eventType: "run.received",
        automationId: null,
        automationEnvironmentId: null,
        environmentId: null,
        severity: null,
        incidentId: null,
      }),
    ).toBe(false);
    expect(
      ruleMatchesEvent(
        { ...baseRule, enabled: false },
        {
          eventType: "incident.opened",
          automationId: null,
          automationEnvironmentId: null,
          environmentId: null,
          severity: null,
          incidentId: null,
        },
      ),
    ).toBe(false);
  });

  it("honors sendRecovery and scope filters", () => {
    expect(
      ruleMatchesEvent(
        { ...baseRule, sendRecovery: false },
        {
          eventType: "reporting.recovered",
          automationId: "a1",
          automationEnvironmentId: "ae1",
          environmentId: "e1",
          severity: null,
          incidentId: "i1",
        },
      ),
    ).toBe(false);

    expect(
      ruleMatchesEvent(
        { ...baseRule, automationEnvironmentId: "ae1" },
        {
          eventType: "incident.opened",
          automationId: "a1",
          automationEnvironmentId: "ae2",
          environmentId: "e1",
          severity: null,
          incidentId: "i1",
        },
      ),
    ).toBe(false);
  });

  it("applies cooldown windows", () => {
    const now = new Date("2026-08-01T12:00:00.000Z");
    expect(
      isInCooldown({
        lastDeliveredAt: new Date("2026-08-01T11:30:00.000Z"),
        cooldownSeconds: 3600,
        now,
      }),
    ).toBe(true);
    expect(
      isInCooldown({
        lastDeliveredAt: new Date("2026-08-01T10:00:00.000Z"),
        cooldownSeconds: 3600,
        now,
      }),
    ).toBe(false);
  });

  it("builds deterministic idempotency keys", () => {
    expect(deliveryIdempotencyKey("rule", "event")).toBe("alert:rule:event:event");
  });
});
