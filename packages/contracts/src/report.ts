import { z } from "zod";

export const REPORT_STATUSES = ["success", "warning", "failure"] as const;
export const REPORT_SEVERITIES = ["low", "medium", "high", "critical"] as const;

const jsonPrimitive = z.union([z.string(), z.number(), z.boolean(), z.null()]);
type JsonValue = z.infer<typeof jsonPrimitive> | { [key: string]: JsonValue } | JsonValue[];

const jsonValue: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([jsonPrimitive, z.array(jsonValue), z.record(jsonValue)]),
);

const jsonObject = z.record(jsonValue);

export const reportErrorSchema = z.object({
  code: z.string().trim().max(128).nullable().optional(),
  message: z.string().trim().min(1).max(4000),
  count: z.number().int().nonnegative().nullable().optional(),
  stackTrace: z.string().max(16_000).nullable().optional(),
  details: jsonObject.optional().default({}),
});

export const reportWarningSchema = z.object({
  code: z.string().trim().max(128).nullable().optional(),
  message: z.string().trim().min(1).max(4000),
  count: z.number().int().nonnegative().nullable().optional(),
  details: jsonObject.optional().default({}),
});

export const reportArtifactSchema = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.string().trim().min(1).max(64),
  url: z.string().url().max(2000),
  metadata: jsonObject.optional().default({}),
});

export const reportSourceSchema = z
  .object({
    type: z.string().trim().min(1).max(64).optional(),
    url: z.string().url().max(2000).optional(),
    jobName: z.string().trim().max(200).optional(),
    buildNumber: z.union([z.string().max(64), z.number()]).optional(),
  })
  .passthrough();

export const reportGitSchema = z
  .object({
    repository: z.string().trim().max(300).optional(),
    branch: z.string().trim().max(200).optional(),
    commitSha: z.string().trim().max(64).optional(),
  })
  .passthrough();

/** Metrics may arrive as a map or an array; normalized in the domain layer. */
export const reportMetricsSchema = z.union([
  z.record(z.union([z.number(), z.string(), z.boolean(), z.null()])),
  z.array(
    z.object({
      name: z.string().trim().min(1).max(128),
      numericValue: z.number().nullable().optional(),
      textValue: z.string().max(2000).nullable().optional(),
      unit: z.string().max(64).nullable().optional(),
    }),
  ),
]);

export const createReportSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    externalRunId: z.string().trim().min(1).max(200).optional(),
    idempotencyKey: z.string().trim().min(1).max(200).optional(),
    status: z.enum(REPORT_STATUSES),
    severity: z.enum(REPORT_SEVERITIES).optional(),
    message: z.string().trim().min(1).max(4000),
    summary: z.string().trim().max(4000).optional(),
    startedAt: z.string().datetime().optional(),
    finishedAt: z.string().datetime().optional(),
    durationMs: z.number().int().nonnegative().nullable().optional(),
    source: reportSourceSchema.nullable().optional(),
    git: reportGitSchema.nullable().optional(),
    metrics: reportMetricsSchema.optional(),
    errors: z.array(reportErrorSchema).max(50).optional().default([]),
    warnings: z.array(reportWarningSchema).max(50).optional().default([]),
    artifacts: z.array(reportArtifactSchema).max(20).optional().default([]),
    payload: jsonObject.optional().default({}),
    metadata: jsonObject.optional().default({}),
  })
  .superRefine((value, ctx) => {
    if (value.startedAt && value.finishedAt) {
      const started = Date.parse(value.startedAt);
      const finished = Date.parse(value.finishedAt);
      if (!Number.isNaN(started) && !Number.isNaN(finished) && finished < started) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["finishedAt"],
          message: "finishedAt must be greater than or equal to startedAt",
        });
      }
    }
    if (value.durationMs !== undefined && value.durationMs !== null && value.durationMs < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["durationMs"],
        message: "durationMs must be zero or positive",
      });
    }
  });

export const createApiKeySchema = z.object({
  name: z.string().trim().min(2).max(100),
  automationSlug: z.string().trim().min(2).max(100),
  environmentId: z.string().uuid(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export const reportIngestResponseSchema = z.object({
  data: z.object({
    runId: z.string().uuid(),
    status: z.enum(REPORT_STATUSES).optional(),
    receivedAt: z.string().datetime().optional(),
    automation: z.string().optional(),
    environment: z.string().optional(),
    health: z.string().optional(),
    nextExpectedAt: z.string().datetime().nullable().optional(),
    missingAt: z.string().datetime().nullable().optional(),
    duplicate: z.boolean(),
  }),
});

export type CreateReportInput = z.infer<typeof createReportSchema>;
export type CreateApiKeyInput = z.infer<typeof createApiKeySchema>;
export type ReportIngestResponse = z.infer<typeof reportIngestResponseSchema>;
