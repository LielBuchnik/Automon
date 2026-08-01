import { relations } from "drizzle-orm";
import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { automationEnvironments } from "./automations.js";
import { organizations } from "./organizations.js";

export const maintenanceWindows = pgTable(
  "maintenance_windows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    automationEnvironmentId: uuid("automation_environment_id")
      .notNull()
      .references(() => automationEnvironments.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("maintenance_windows_auto_env_range_idx").on(
      table.automationEnvironmentId,
      table.startsAt,
      table.endsAt,
    ),
  ],
);

export const maintenanceWindowsRelations = relations(maintenanceWindows, ({ one }) => ({
  organization: one(organizations, {
    fields: [maintenanceWindows.organizationId],
    references: [organizations.id],
  }),
  automationEnvironment: one(automationEnvironments, {
    fields: [maintenanceWindows.automationEnvironmentId],
    references: [automationEnvironments.id],
  }),
}));
