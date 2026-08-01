import { z } from "zod";

export const AUTOMATION_CATEGORIES = [
  "data-validation",
  "api-test",
  "billing",
  "etl",
  "reconciliation",
  "security",
  "backup",
  "reporting",
  "synthetic-monitoring",
  "other",
] as const;

export const automationCategorySchema = z.enum(AUTOMATION_CATEGORIES);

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

export const listAutomationsQuerySchema = z.object({
  q: z.string().trim().optional(),
  environmentId: z.string().uuid().optional(),
  category: automationCategorySchema.optional(),
  tag: z.string().trim().optional(),
  enabled: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  sort: z.enum(["name_asc", "name_desc"]).default("name_asc"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const automationTagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
});

export const automationListItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  category: automationCategorySchema,
  enabled: z.boolean(),
  currentHealth: z.string(),
  environment: z.object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    isProduction: z.boolean(),
  }),
  primaryOwner: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string().email(),
  }),
  tags: z.array(automationTagSchema),
  intervalSeconds: z.number().int(),
  gracePeriodSeconds: z.number().int(),
  latestReportLabel: z.string(),
  latestReportStatus: z.enum(["success", "warning", "failure"]).nullable(),
  latestReportAt: z.string().datetime().nullable(),
  waitingForFirstReport: z.boolean(),
});

export const automationDetailsSchema = automationListItemSchema.extend({
  description: z.string(),
  team: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      slug: z.string(),
    })
    .nullable(),
  monitoringEnabled: z.boolean(),
  timezone: z.string(),
  monitoringStartsAt: z.string().datetime().nullable(),
  maxRuntimeSeconds: z.number().int().nullable(),
  nextExpectedAt: z.string().datetime().nullable(),
  missingAt: z.string().datetime().nullable(),
  firstReportAt: z.string().datetime().nullable(),
  statusMessage: z.string(),
  nextExpectedLabel: z.string(),
  latestReportMessage: z.string().nullable(),
  lastEffectiveRunId: z.string().uuid().nullable(),
  automationEnvironmentId: z.string().uuid(),
});

export type CreateAutomationInput = z.infer<typeof createAutomationSchema>;
export type UpdateAutomationInput = z.infer<typeof updateAutomationSchema>;
export type ListAutomationsQuery = z.infer<typeof listAutomationsQuerySchema>;
export type AutomationListItem = z.infer<typeof automationListItemSchema>;
export type AutomationDetails = z.infer<typeof automationDetailsSchema>;
