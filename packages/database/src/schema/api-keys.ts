import { relations } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp, uniqueIndex, uuid, index } from "drizzle-orm/pg-core";
import { user } from "./auth.js";
import { automationEnvironments, automations, environments } from "./automations.js";
import { organizations } from "./organizations.js";

export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    keyId: text("key_id").notNull(),
    secretHash: text("secret_hash").notNull(),
    name: text("name").notNull(),
    automationId: uuid("automation_id")
      .notNull()
      .references(() => automations.id, { onDelete: "cascade" }),
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => environments.id, { onDelete: "restrict" }),
    automationEnvironmentId: uuid("automation_environment_id")
      .notNull()
      .references(() => automationEnvironments.id, { onDelete: "cascade" }),
    permissions: jsonb("permissions").$type<string[]>().notNull().default(["reports:write"]),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    replacedByKeyId: text("replaced_by_key_id"),
    rotationOverlapEndsAt: timestamp("rotation_overlap_ends_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("api_keys_key_id_uidx").on(table.keyId),
    index("api_keys_org_automation_env_idx").on(
      table.organizationId,
      table.automationEnvironmentId,
    ),
  ],
);

export const apiKeysRelations = relations(apiKeys, ({ one }) => ({
  organization: one(organizations, {
    fields: [apiKeys.organizationId],
    references: [organizations.id],
  }),
  automation: one(automations, {
    fields: [apiKeys.automationId],
    references: [automations.id],
  }),
  environment: one(environments, {
    fields: [apiKeys.environmentId],
    references: [environments.id],
  }),
  automationEnvironment: one(automationEnvironments, {
    fields: [apiKeys.automationEnvironmentId],
    references: [automationEnvironments.id],
  }),
  createdByUser: one(user, {
    fields: [apiKeys.createdBy],
    references: [user.id],
  }),
}));
