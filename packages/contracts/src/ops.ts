import { z } from "zod";
import { automationCategorySchema } from "./categories.js";

/** Success-rate window used across operational UI (documented Phase 5 default). */
export const SUCCESS_RATE_WINDOW_DAYS = 7;

export const healthFilterSchema = z.enum([
  "unknown",
  "healthy",
  "warning",
  "failing",
  "delayed",
  "missing",
  "maintenance",
  "disabled",
  "running",
  "stuck",
]);

export const attentionQuickFilterSchema = z.enum([
  "all",
  "attention",
  "missing",
  "failing",
  "delayed",
  "warning",
  "healthy",
  "disabled",
  "maintenance",
  "mine",
  "production",
]);

export const automationOpsSortSchema = z.enum([
  "attention",
  "failing_first",
  "missing_first",
  "warning_first",
  "latest_report",
  "oldest_report",
  "name_asc",
  "name_desc",
  "most_overdue",
  "lowest_success_rate",
  "longest_avg_duration",
  "next_expected",
]);

export const listAutomationsQuerySchema = z.object({
  q: z.string().trim().optional(),
  environmentId: z.string().uuid().optional(),
  category: automationCategorySchema.optional(),
  tag: z.string().trim().optional(),
  ownerId: z.string().optional(),
  teamId: z.string().uuid().optional(),
  enabled: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === true || value === "true")),
  health: healthFilterSchema.optional(),
  latestStatus: z.enum(["success", "warning", "failure"]).optional(),
  activeIncident: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === true || value === "true")),
  quick: attentionQuickFilterSchema.optional().default("all"),
  reportAgeHours: z.coerce.number().int().positive().optional(),
  sort: automationOpsSortSchema.default("attention"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const automationListItemSchema = z.object({
  id: z.string().uuid(),
  automationEnvironmentId: z.string().uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  category: automationCategorySchema,
  enabled: z.boolean(),
  monitoringEnabled: z.boolean(),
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
  team: z
    .object({
      id: z.string().uuid(),
      name: z.string(),
      slug: z.string(),
    })
    .nullable(),
  tags: z.array(
    z.object({
      id: z.string().uuid(),
      name: z.string(),
      slug: z.string(),
    }),
  ),
  intervalSeconds: z.number().int(),
  gracePeriodSeconds: z.number().int(),
  latestReportLabel: z.string(),
  latestReportStatus: z.enum(["success", "warning", "failure"]).nullable(),
  latestReportAt: z.string().datetime().nullable(),
  nextExpectedAt: z.string().datetime().nullable(),
  missingAt: z.string().datetime().nullable(),
  overdueSeconds: z.number().nullable(),
  waitingForFirstReport: z.boolean(),
  successRate: z.number().nullable(),
  warningRate: z.number().nullable(),
  runCount: z.number().int(),
  averageDurationMs: z.number().nullable(),
  activeIncident: z
    .object({
      id: z.string().uuid(),
      incidentType: z.string(),
      status: z.string(),
      openedAt: z.string().datetime(),
    })
    .nullable(),
  sourceType: z.string().nullable(),
});

export const listRunsQuerySchema = z.object({
  status: z.enum(["success", "warning", "failure"]).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  sourceType: z.string().trim().optional(),
  hasErrors: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  hasWarnings: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  externalRunId: z.string().trim().optional(),
  sort: z
    .enum(["newest", "oldest", "longest_duration", "shortest_duration", "errors_first"])
    .default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const listIncidentsQuerySchema = z.object({
  scope: z.enum(["active", "resolved", "all"]).default("active"),
  incidentType: z.enum(["missing", "failure", "warning", "stuck"]).optional(),
  status: z.enum(["open", "acknowledged", "investigating", "monitoring", "resolved"]).optional(),
  severity: z.enum(["low", "medium", "high", "critical"]).optional(),
  environmentId: z.string().uuid().optional(),
  ownerId: z.string().optional(),
  automationSlug: z.string().trim().optional(),
  openedFrom: z.string().datetime().optional(),
  openedTo: z.string().datetime().optional(),
  resolvedFrom: z.string().datetime().optional(),
  resolvedTo: z.string().datetime().optional(),
  sort: z
    .enum([
      "newest_opened",
      "oldest_open",
      "longest_active",
      "recently_resolved",
      "severity",
      "name_asc",
    ])
    .default("newest_opened"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const listMissingQuerySchema = z.object({
  q: z.string().trim().optional(),
  ownerId: z.string().optional(),
  environmentId: z.string().uuid().optional(),
  tag: z.string().trim().optional(),
  sort: z.enum(["most_overdue", "newest_missing", "name_asc"]).default("most_overdue"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

export type ListAutomationsQuery = z.infer<typeof listAutomationsQuerySchema>;
export type AutomationListItem = z.infer<typeof automationListItemSchema>;
export type ListRunsQuery = z.infer<typeof listRunsQuerySchema>;
export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;
export type ListMissingQuery = z.infer<typeof listMissingQuerySchema>;
