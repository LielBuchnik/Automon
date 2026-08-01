import { relations, sql } from "drizzle-orm";
import {
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { automationEnvironments } from "./automations.js";
import { organizations } from "./organizations.js";
import { runs } from "./runs.js";

export const incidentTypeEnum = pgEnum("incident_type", ["missing", "failure", "warning", "stuck"]);

export const incidentStatusEnum = pgEnum("incident_status", [
  "open",
  "acknowledged",
  "investigating",
  "monitoring",
  "resolved",
]);

export const incidentSeverityEnum = pgEnum("incident_severity", [
  "low",
  "medium",
  "high",
  "critical",
]);

export const incidents = pgTable(
  "incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationEnvironmentId: uuid("automation_environment_id")
      .notNull()
      .references(() => automationEnvironments.id, { onDelete: "cascade" }),
    incidentType: incidentTypeEnum("incident_type").notNull(),
    status: incidentStatusEnum("status").notNull().default("open"),
    severity: incidentSeverityEnum("severity").notNull().default("high"),
    title: text("title").notNull(),
    summary: text("summary"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedBy: text("acknowledged_by").references(() => user.id, { onDelete: "set null" }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    openingRunId: uuid("opening_run_id").references(() => runs.id, { onDelete: "set null" }),
    resolutionRunId: uuid("resolution_run_id").references(() => runs.id, {
      onDelete: "set null",
    }),
    lastEventAt: timestamp("last_event_at", { withTimezone: true }).notNull().defaultNow(),
    dedupeKey: text("dedupe_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("incidents_one_active_per_type")
      .on(table.organizationId, table.automationEnvironmentId, table.incidentType)
      .where(sql`${table.status} in ('open', 'acknowledged', 'investigating', 'monitoring')`),
    index("incidents_org_status_idx").on(table.organizationId, table.status),
    index("incidents_auto_env_idx").on(table.automationEnvironmentId),
  ],
);

export const incidentEvents = pgTable(
  "incident_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incidents.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("incident_events_incident_idx").on(table.incidentId, table.createdAt),
    index("incident_events_org_type_created_idx").on(
      table.organizationId,
      table.eventType,
      table.createdAt,
    ),
  ],
);

export const incidentsRelations = relations(incidents, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [incidents.organizationId],
    references: [organizations.id],
  }),
  automationEnvironment: one(automationEnvironments, {
    fields: [incidents.automationEnvironmentId],
    references: [automationEnvironments.id],
  }),
  events: many(incidentEvents),
}));

export const incidentEventsRelations = relations(incidentEvents, ({ one }) => ({
  incident: one(incidents, {
    fields: [incidentEvents.incidentId],
    references: [incidents.id],
  }),
}));

export type IncidentType = (typeof incidentTypeEnum.enumValues)[number];
export type IncidentStatus = (typeof incidentStatusEnum.enumValues)[number];
