import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  index,
} from "drizzle-orm/pg-core";
import { apiKeys } from "./api-keys.js";
import { automationEnvironments, automations, environments } from "./automations.js";
import { organizations } from "./organizations.js";

export const runStatusEnum = pgEnum("run_status", ["success", "warning", "failure"]);
export const runSeverityEnum = pgEnum("run_severity", ["low", "medium", "high", "critical"]);

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => environments.id, { onDelete: "restrict" }),
    automationEnvironmentId: uuid("automation_environment_id")
      .notNull()
      .references(() => automationEnvironments.id, { onDelete: "cascade" }),
    apiKeyId: uuid("api_key_id")
      .notNull()
      .references(() => apiKeys.id, { onDelete: "restrict" }),
    externalRunId: text("external_run_id"),
    idempotencyKey: text("idempotency_key"),
    status: runStatusEnum("status").notNull(),
    severity: runSeverityEnum("severity"),
    message: text("message").notNull(),
    summary: text("summary"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    effectiveReportAt: timestamp("effective_report_at", { withTimezone: true }).notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    source: jsonb("source").$type<Record<string, unknown> | null>(),
    git: jsonb("git").$type<Record<string, unknown> | null>(),
    payloadTruncated: boolean("payload_truncated").notNull().default(false),
    clientStartedAt: timestamp("client_started_at", { withTimezone: true }),
    clientFinishedAt: timestamp("client_finished_at", { withTimezone: true }),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("runs_org_auto_env_external_run_uidx")
      .on(table.organizationId, table.automationEnvironmentId, table.externalRunId)
      .where(sql`${table.externalRunId} is not null`),
    uniqueIndex("runs_org_auto_env_idempotency_uidx")
      .on(table.organizationId, table.automationEnvironmentId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    index("runs_org_auto_env_received_idx").on(
      table.organizationId,
      table.automationEnvironmentId,
      table.receivedAt,
    ),
    index("runs_org_received_idx").on(table.organizationId, table.receivedAt),
    index("runs_org_status_received_idx").on(table.organizationId, table.status, table.receivedAt),
  ],
);

export const runMetrics = pgTable(
  "run_metrics",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    numericValue: doublePrecision("numeric_value"),
    textValue: text("text_value"),
    unit: text("unit"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("run_metrics_run_idx").on(table.runId),
    index("run_metrics_org_name_created_idx").on(table.organizationId, table.name, table.createdAt),
    check(
      "run_metrics_value_present_check",
      sql`${table.numericValue} is not null or ${table.textValue} is not null`,
    ),
  ],
);

export const runErrors = pgTable(
  "run_errors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    code: text("code"),
    message: text("message").notNull(),
    errorCount: integer("error_count"),
    stackTrace: text("stack_trace"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("run_errors_run_idx").on(table.runId)],
);

export const runWarnings = pgTable(
  "run_warnings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    code: text("code"),
    message: text("message").notNull(),
    warningCount: integer("warning_count"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("run_warnings_run_idx").on(table.runId)],
);

export const runArtifacts = pgTable(
  "run_artifacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: text("type").notNull(),
    url: text("url").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("run_artifacts_run_idx").on(table.runId)],
);

export const runsRelations = relations(runs, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [runs.organizationId],
    references: [organizations.id],
  }),
  automation: one(automations, {
    fields: [runs.automationId],
    references: [automations.id],
  }),
  environment: one(environments, {
    fields: [runs.environmentId],
    references: [environments.id],
  }),
  automationEnvironment: one(automationEnvironments, {
    fields: [runs.automationEnvironmentId],
    references: [automationEnvironments.id],
  }),
  apiKey: one(apiKeys, {
    fields: [runs.apiKeyId],
    references: [apiKeys.id],
  }),
  metrics: many(runMetrics),
  errors: many(runErrors),
  warnings: many(runWarnings),
  artifacts: many(runArtifacts),
}));

export const runMetricsRelations = relations(runMetrics, ({ one }) => ({
  run: one(runs, { fields: [runMetrics.runId], references: [runs.id] }),
}));

export const runErrorsRelations = relations(runErrors, ({ one }) => ({
  run: one(runs, { fields: [runErrors.runId], references: [runs.id] }),
}));

export const runWarningsRelations = relations(runWarnings, ({ one }) => ({
  run: one(runs, { fields: [runWarnings.runId], references: [runs.id] }),
}));

export const runArtifactsRelations = relations(runArtifacts, ({ one }) => ({
  run: one(runs, { fields: [runArtifacts.runId], references: [runs.id] }),
}));

export type RunStatus = (typeof runStatusEnum.enumValues)[number];
export type RunSeverity = (typeof runSeverityEnum.enumValues)[number];
