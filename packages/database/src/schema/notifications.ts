import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { automationEnvironments, automations, environments } from "./automations.js";
import { organizations } from "./organizations.js";
import { outboxEvents } from "./outbox.js";

export const notificationChannelTypeEnum = pgEnum("notification_channel_type", ["webhook"]);

export const notificationTestStatusEnum = pgEnum("notification_test_status", ["success", "failed"]);

export const notificationDeliveryStatusEnum = pgEnum("notification_delivery_status", [
  "pending",
  "delivered",
  "failed",
]);

export const notificationChannels = pgTable(
  "notification_channels",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    type: notificationChannelTypeEnum("type").notNull().default("webhook"),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    configurationEncrypted: text("configuration_encrypted").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastTestedAt: timestamp("last_tested_at", { withTimezone: true }),
    lastTestStatus: notificationTestStatusEnum("last_test_status"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [
    index("notification_channels_org_idx").on(table.organizationId),
    index("notification_channels_org_enabled_idx").on(table.organizationId, table.enabled),
  ],
);

export const alertRules = pgTable(
  "alert_rules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationId: uuid("automation_id").references(() => automations.id, { onDelete: "cascade" }),
    automationEnvironmentId: uuid("automation_environment_id").references(
      () => automationEnvironments.id,
      { onDelete: "cascade" },
    ),
    channelId: uuid("channel_id")
      .notNull()
      .references(() => notificationChannels.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    eventTypes: jsonb("event_types").$type<string[]>().notNull().default([]),
    severityFilter: text("severity_filter"),
    environmentFilter: uuid("environment_filter").references(() => environments.id, {
      onDelete: "set null",
    }),
    cooldownSeconds: integer("cooldown_seconds").notNull().default(3600),
    repeatIntervalSeconds: integer("repeat_interval_seconds"),
    sendRecovery: boolean("send_recovery").notNull().default(true),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("alert_rules_org_idx").on(table.organizationId),
    index("alert_rules_channel_idx").on(table.channelId),
    index("alert_rules_org_enabled_idx").on(table.organizationId, table.enabled),
  ],
);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    outboxEventId: uuid("outbox_event_id").references(() => outboxEvents.id, {
      onDelete: "set null",
    }),
    channelId: uuid("channel_id").references(() => notificationChannels.id, {
      onDelete: "set null",
    }),
    alertRuleId: uuid("alert_rule_id").references(() => alertRules.id, { onDelete: "set null" }),
    deliveryType: text("delivery_type").notNull().default("webhook"),
    status: notificationDeliveryStatusEnum("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    responseStatus: integer("response_status"),
    responseExcerpt: text("response_excerpt"),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("notification_deliveries_idempotency_uidx").on(table.idempotencyKey),
    index("notification_deliveries_outbox_idx").on(table.outboxEventId),
    index("notification_deliveries_org_created_idx").on(table.organizationId, table.createdAt),
    index("notification_deliveries_channel_idx").on(table.channelId),
  ],
);

export const notificationChannelsRelations = relations(notificationChannels, ({ one, many }) => ({
  organization: one(organizations, {
    fields: [notificationChannels.organizationId],
    references: [organizations.id],
  }),
  createdByUser: one(user, {
    fields: [notificationChannels.createdBy],
    references: [user.id],
  }),
  alertRules: many(alertRules),
  deliveries: many(notificationDeliveries),
}));

export const alertRulesRelations = relations(alertRules, ({ one }) => ({
  organization: one(organizations, {
    fields: [alertRules.organizationId],
    references: [organizations.id],
  }),
  channel: one(notificationChannels, {
    fields: [alertRules.channelId],
    references: [notificationChannels.id],
  }),
  automation: one(automations, {
    fields: [alertRules.automationId],
    references: [automations.id],
  }),
  automationEnvironment: one(automationEnvironments, {
    fields: [alertRules.automationEnvironmentId],
    references: [automationEnvironments.id],
  }),
}));

export const notificationDeliveriesRelations = relations(notificationDeliveries, ({ one }) => ({
  organization: one(organizations, {
    fields: [notificationDeliveries.organizationId],
    references: [organizations.id],
  }),
  outboxEvent: one(outboxEvents, {
    fields: [notificationDeliveries.outboxEventId],
    references: [outboxEvents.id],
  }),
  channel: one(notificationChannels, {
    fields: [notificationDeliveries.channelId],
    references: [notificationChannels.id],
  }),
  alertRule: one(alertRules, {
    fields: [notificationDeliveries.alertRuleId],
    references: [alertRules.id],
  }),
}));
