import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { organizations } from "./organizations.js";

export const automationCategoryEnum = pgEnum("automation_category", [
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
]);

export const scheduleTypeEnum = pgEnum("schedule_type", ["interval", "cron"]);

export const automationHealthEnum = pgEnum("automation_health", [
  "unknown",
  "healthy",
  "warning",
  "failing",
  "running",
  "delayed",
  "missing",
  "stuck",
  "maintenance",
  "disabled",
]);

export const environments = pgTable(
  "environments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    isProduction: boolean("is_production").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("environments_org_slug_uidx").on(table.organizationId, table.slug)],
);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("teams_org_slug_uidx").on(table.organizationId, table.slug)],
);

export const automations = pgTable(
  "automations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    category: automationCategoryEnum("category").notNull(),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "set null" }),
    primaryOwnerId: text("primary_owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    enabled: boolean("enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("automations_org_slug_uidx").on(table.organizationId, table.slug)],
);

export const automationEnvironments = pgTable(
  "automation_environments",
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
    monitoringEnabled: boolean("monitoring_enabled").notNull().default(true),
    scheduleType: scheduleTypeEnum("schedule_type").notNull().default("interval"),
    intervalSeconds: integer("interval_seconds").notNull(),
    cronExpression: text("cron_expression"),
    timezone: text("timezone").notNull().default("UTC"),
    gracePeriodSeconds: integer("grace_period_seconds").notNull().default(0),
    maxRuntimeSeconds: integer("max_runtime_seconds"),
    monitoringStartsAt: timestamp("monitoring_starts_at", { withTimezone: true }),
    firstReportAt: timestamp("first_report_at", { withTimezone: true }),
    currentHealth: automationHealthEnum("current_health").notNull().default("unknown"),
    currentHealthChangedAt: timestamp("current_health_changed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    nextExpectedAt: timestamp("next_expected_at", { withTimezone: true }),
    missingAt: timestamp("missing_at", { withTimezone: true }),
    lastReportAt: timestamp("last_report_at", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastWarningAt: timestamp("last_warning_at", { withTimezone: true }),
    lastFailureAt: timestamp("last_failure_at", { withTimezone: true }),
    lastEffectiveRunId: uuid("last_effective_run_id"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("automation_environments_org_auto_env_uidx").on(
      table.organizationId,
      table.automationId,
      table.environmentId,
    ),
    index("automation_environments_next_expected_idx")
      .on(table.nextExpectedAt)
      .where(
        sql`${table.monitoringEnabled} = true and ${table.nextExpectedAt} is not null and ${table.currentHealth} in ('healthy', 'warning', 'failing', 'unknown')`,
      ),
    index("automation_environments_missing_at_idx")
      .on(table.missingAt)
      .where(
        sql`${table.monitoringEnabled} = true and ${table.missingAt} is not null and ${table.currentHealth} in ('healthy', 'warning', 'failing', 'delayed', 'unknown')`,
      ),
    index("automation_environments_org_health_idx").on(table.organizationId, table.currentHealth),
  ],
);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("tags_org_slug_uidx").on(table.organizationId, table.slug)],
);

export const automationTags = pgTable(
  "automation_tags",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("automation_tags_org_auto_tag_uidx").on(
      table.organizationId,
      table.automationId,
      table.tagId,
    ),
  ],
);

export const environmentsRelations = relations(environments, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [environments.organizationId],
    references: [organizations.id],
  }),
  automationEnvironments: many(automationEnvironments),
}));

export const teamsRelations = relations(teams, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [teams.organizationId],
    references: [organizations.id],
  }),
  automations: many(automations),
}));

export const automationsRelations = relations(automations, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [automations.organizationId],
    references: [organizations.id],
  }),
  team: one(teams, {
    fields: [automations.teamId],
    references: [teams.id],
  }),
  primaryOwner: one(user, {
    fields: [automations.primaryOwnerId],
    references: [user.id],
  }),
  environments: many(automationEnvironments),
  tags: many(automationTags),
}));

export const automationEnvironmentsRelations = relations(automationEnvironments, ({ one }) => ({
  organization: one(organizations, {
    fields: [automationEnvironments.organizationId],
    references: [organizations.id],
  }),
  automation: one(automations, {
    fields: [automationEnvironments.automationId],
    references: [automations.id],
  }),
  environment: one(environments, {
    fields: [automationEnvironments.environmentId],
    references: [environments.id],
  }),
  // FK to runs.last_effective_run_id is added in migration 0002 after runs exists.
}));

export const tagsRelations = relations(tags, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [tags.organizationId],
    references: [organizations.id],
  }),
  automationTags: many(automationTags),
}));

export const automationTagsRelations = relations(automationTags, ({ one }) => ({
  organization: one(organizations, {
    fields: [automationTags.organizationId],
    references: [organizations.id],
  }),
  automation: one(automations, {
    fields: [automationTags.automationId],
    references: [automations.id],
  }),
  tag: one(tags, {
    fields: [automationTags.tagId],
    references: [tags.id],
  }),
}));

export type AutomationCategory = (typeof automationCategoryEnum.enumValues)[number];
export type ScheduleType = (typeof scheduleTypeEnum.enumValues)[number];
export type AutomationHealth = (typeof automationHealthEnum.enumValues)[number];

/** Ensures soft-deleted rows are excluded from default queries when used. */
export const notDeleted = sql`deleted_at is null`;
