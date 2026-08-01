import { and, desc, eq, isNull } from "drizzle-orm";
import { canManageOrganization } from "@automon/auth";
import type { CreateAlertRuleInput, UpdateAlertRuleInput } from "@automon/contracts";
import {
  alertRules,
  automationEnvironments,
  automations,
  notificationChannels,
  type Database,
} from "@automon/database";
import type { Actor } from "../automations/service.js";
import { writeAuditLog } from "../audit/write.js";
import { badRequest, forbidden, notFound } from "../errors.js";

type Db = Database["db"];

function assertAdmin(actor: Actor) {
  if (!canManageOrganization(actor.role)) throw forbidden("Admin role required");
}

function mapRule(row: typeof alertRules.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled,
    channelId: row.channelId,
    eventTypes: row.eventTypes,
    automationId: row.automationId,
    automationEnvironmentId: row.automationEnvironmentId,
    environmentFilter: row.environmentFilter,
    severityFilter: row.severityFilter,
    cooldownSeconds: row.cooldownSeconds,
    repeatIntervalSeconds: row.repeatIntervalSeconds,
    sendRecovery: row.sendRecovery,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAlertRules(db: Db, actor: Actor) {
  assertAdmin(actor);
  const rows = await db.query.alertRules.findMany({
    where: eq(alertRules.organizationId, actor.organizationId),
    orderBy: [desc(alertRules.createdAt)],
  });
  return rows.map(mapRule);
}

export async function createAlertRule(db: Db, actor: Actor, input: CreateAlertRuleInput) {
  assertAdmin(actor);

  const channel = await db.query.notificationChannels.findFirst({
    where: and(
      eq(notificationChannels.id, input.channelId),
      eq(notificationChannels.organizationId, actor.organizationId),
      isNull(notificationChannels.deletedAt),
    ),
  });
  if (!channel) throw notFound("Channel not found");

  const automationEnvironmentId = input.automationEnvironmentId ?? null;
  let automationId = input.automationId ?? null;

  if (automationEnvironmentId) {
    const ae = await db.query.automationEnvironments.findFirst({
      where: and(
        eq(automationEnvironments.id, automationEnvironmentId),
        eq(automationEnvironments.organizationId, actor.organizationId),
      ),
    });
    if (!ae) throw notFound("Automation environment not found");
    automationId = ae.automationId;
  } else if (automationId) {
    const automation = await db.query.automations.findFirst({
      where: and(
        eq(automations.id, automationId),
        eq(automations.organizationId, actor.organizationId),
        isNull(automations.deletedAt),
      ),
    });
    if (!automation) throw notFound("Automation not found");
  }

  const [created] = await db
    .insert(alertRules)
    .values({
      organizationId: actor.organizationId,
      channelId: input.channelId,
      name: input.name.trim(),
      enabled: input.enabled,
      eventTypes: input.eventTypes,
      automationId,
      automationEnvironmentId,
      environmentFilter: input.environmentFilter ?? null,
      severityFilter: input.severityFilter ?? null,
      cooldownSeconds: input.cooldownSeconds,
      repeatIntervalSeconds: input.repeatIntervalSeconds ?? null,
      sendRecovery: input.sendRecovery,
      createdBy: actor.userId,
    })
    .returning();

  if (!created) throw badRequest("Failed to create alert rule");

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: "alert_rule.created",
    resourceType: "alert_rule",
    resourceId: created.id,
    metadata: {
      name: created.name,
      channelId: created.channelId,
      eventTypes: created.eventTypes,
    },
  });

  return mapRule(created);
}

export async function updateAlertRule(
  db: Db,
  actor: Actor,
  ruleId: string,
  input: UpdateAlertRuleInput,
) {
  assertAdmin(actor);
  const existing = await db.query.alertRules.findFirst({
    where: and(eq(alertRules.id, ruleId), eq(alertRules.organizationId, actor.organizationId)),
  });
  if (!existing) throw notFound("Alert rule not found");

  if (input.channelId) {
    const channel = await db.query.notificationChannels.findFirst({
      where: and(
        eq(notificationChannels.id, input.channelId),
        eq(notificationChannels.organizationId, actor.organizationId),
        isNull(notificationChannels.deletedAt),
      ),
    });
    if (!channel) throw notFound("Channel not found");
  }

  const [updated] = await db
    .update(alertRules)
    .set({
      name: input.name?.trim() ?? existing.name,
      enabled: input.enabled ?? existing.enabled,
      channelId: input.channelId ?? existing.channelId,
      eventTypes: input.eventTypes ?? existing.eventTypes,
      automationId: input.automationId !== undefined ? input.automationId : existing.automationId,
      automationEnvironmentId:
        input.automationEnvironmentId !== undefined
          ? input.automationEnvironmentId
          : existing.automationEnvironmentId,
      environmentFilter:
        input.environmentFilter !== undefined
          ? input.environmentFilter
          : existing.environmentFilter,
      severityFilter:
        input.severityFilter !== undefined ? input.severityFilter : existing.severityFilter,
      cooldownSeconds: input.cooldownSeconds ?? existing.cooldownSeconds,
      repeatIntervalSeconds:
        input.repeatIntervalSeconds !== undefined
          ? input.repeatIntervalSeconds
          : existing.repeatIntervalSeconds,
      sendRecovery: input.sendRecovery ?? existing.sendRecovery,
      updatedAt: new Date(),
    })
    .where(eq(alertRules.id, existing.id))
    .returning();

  await writeAuditLog(db, {
    organizationId: actor.organizationId,
    actorUserId: actor.userId,
    action: input.enabled === false ? "alert_rule.disabled" : "alert_rule.updated",
    resourceType: "alert_rule",
    resourceId: existing.id,
    metadata: { name: updated?.name, enabled: updated?.enabled },
  });

  return mapRule(updated!);
}
