import { z } from "zod";

export const webhookEventTypeSchema = z.enum([
  "run.warning",
  "run.failure",
  "incident.opened",
  "incident.acknowledged",
  "incident.resolved",
  "reporting.recovered",
  "reporting.resumed",
  "reporting.resumed_but_failed",
  "channel.test",
]);

export const createWebhookChannelSchema = z.object({
  name: z.string().trim().min(2).max(100),
  url: z.string().url().max(2000),
  signingSecret: z.string().min(16).max(256).optional(),
  headers: z.record(z.string().max(200), z.string().max(1000)).optional(),
  timeoutMs: z.coerce.number().int().min(1000).max(60_000).optional(),
  enabled: z.boolean().default(true),
});

export const updateWebhookChannelSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  url: z.string().url().max(2000).optional(),
  signingSecret: z.string().min(16).max(256).optional(),
  headers: z.record(z.string().max(200), z.string().max(1000)).optional(),
  timeoutMs: z.coerce.number().int().min(1000).max(60_000).optional(),
  enabled: z.boolean().optional(),
});

export const createAlertRuleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  channelId: z.string().uuid(),
  eventTypes: z.array(webhookEventTypeSchema).min(1),
  automationId: z.string().uuid().nullable().optional(),
  automationEnvironmentId: z.string().uuid().nullable().optional(),
  environmentFilter: z.string().uuid().nullable().optional(),
  severityFilter: z.enum(["low", "medium", "high", "critical"]).nullable().optional(),
  cooldownSeconds: z.coerce
    .number()
    .int()
    .min(0)
    .max(30 * 24 * 3600)
    .default(3600),
  repeatIntervalSeconds: z.coerce
    .number()
    .int()
    .min(60)
    .max(30 * 24 * 3600)
    .nullable()
    .optional(),
  sendRecovery: z.boolean().default(true),
  enabled: z.boolean().default(true),
});

export const updateAlertRuleSchema = createAlertRuleSchema.partial().extend({
  channelId: z.string().uuid().optional(),
  eventTypes: z.array(webhookEventTypeSchema).min(1).optional(),
});

export const rotateApiKeySchema = z.object({
  overlap: z.enum(["none", "15m", "1h", "24h"]).default("1h"),
});

export const updateOrganizationSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  runRetentionDays: z.coerce.number().int().min(7).max(3650).optional(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(["admin", "member", "viewer"]),
});

export const addMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["admin", "member", "viewer"]).default("member"),
});

export const listAuditQuerySchema = z.object({
  actorId: z.string().optional(),
  action: z.string().trim().optional(),
  resourceType: z.string().trim().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export const listDeliveriesQuerySchema = z.object({
  status: z.enum(["pending", "delivered", "failed"]).optional(),
  channelId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type CreateWebhookChannelInput = z.infer<typeof createWebhookChannelSchema>;
export type UpdateWebhookChannelInput = z.infer<typeof updateWebhookChannelSchema>;
export type CreateAlertRuleInput = z.infer<typeof createAlertRuleSchema>;
export type UpdateAlertRuleInput = z.infer<typeof updateAlertRuleSchema>;
export type RotateApiKeyInput = z.infer<typeof rotateApiKeySchema>;
export type UpdateOrganizationSettingsInput = z.infer<typeof updateOrganizationSettingsSchema>;
export type ListDeliveriesQuery = z.infer<typeof listDeliveriesQuerySchema>;
export type ListAuditQuery = z.infer<typeof listAuditQuerySchema>;
