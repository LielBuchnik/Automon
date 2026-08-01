import { z } from "zod";
import { AUTOMATION_CATEGORIES, automationCategorySchema } from "./categories.js";
import {
  automationListItemSchema,
  listAutomationsQuerySchema,
  type AutomationListItem,
  type ListAutomationsQuery,
} from "./ops.js";

export { AUTOMATION_CATEGORIES, automationCategorySchema };

export const intervalUnitSchema = z.enum(["minutes", "hours"]);

export const createTagSchema = z.object({
  name: z.string().trim().min(1).max(40),
});

export const createAutomationSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug must be lowercase alphanumeric with hyphens"),
  description: z.string().trim().max(2000).default(""),
  category: automationCategorySchema,
  primaryOwnerId: z.string().min(1),
  teamId: z.string().uuid().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  enabled: z.boolean().default(true),
  environmentId: z.string().uuid(),
  monitoringEnabled: z.boolean().default(true),
  intervalValue: z.coerce.number().int().positive(),
  intervalUnit: intervalUnitSchema,
  gracePeriodSeconds: z.coerce
    .number()
    .int()
    .min(0)
    .max(7 * 24 * 60 * 60),
  timezone: z.string().trim().min(1).max(64),
  monitoringStartsAt: z.string().datetime().nullable().optional(),
  maxRuntimeSeconds: z.coerce.number().int().positive().nullable().optional(),
});

export const updateAutomationSchema = createAutomationSchema.partial().extend({
  enabled: z.boolean().optional(),
  monitoringEnabled: z.boolean().optional(),
});

export { listAutomationsQuerySchema, automationListItemSchema };
export type { ListAutomationsQuery, AutomationListItem };

export const automationTagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
});

export const automationDetailsSchema = automationListItemSchema.extend({
  timezone: z.string(),
  monitoringStartsAt: z.string().datetime().nullable(),
  maxRuntimeSeconds: z.number().int().nullable(),
  firstReportAt: z.string().datetime().nullable(),
  lastSuccessAt: z.string().datetime().nullable(),
  lastWarningAt: z.string().datetime().nullable(),
  lastFailureAt: z.string().datetime().nullable(),
  statusMessage: z.string(),
  nextExpectedLabel: z.string(),
  latestReportMessage: z.string().nullable(),
  lastEffectiveRunId: z.string().uuid().nullable(),
});

export type CreateAutomationInput = z.infer<typeof createAutomationSchema>;
export type UpdateAutomationInput = z.infer<typeof updateAutomationSchema>;
export type AutomationDetails = z.infer<typeof automationDetailsSchema>;
