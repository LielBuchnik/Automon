import { relations } from "drizzle-orm";
import {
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
import { organizations } from "./organizations.js";
import { outboxEvents } from "./outbox.js";

export const notificationDeliveryStatusEnum = pgEnum("notification_delivery_status", [
  "pending",
  "delivered",
  "failed",
]);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    outboxEventId: uuid("outbox_event_id")
      .notNull()
      .references(() => outboxEvents.id, { onDelete: "cascade" }),
    channelId: uuid("channel_id"),
    deliveryType: text("delivery_type").notNull().default("test_log"),
    status: notificationDeliveryStatusEnum("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("notification_deliveries_idempotency_uidx").on(table.idempotencyKey),
    index("notification_deliveries_outbox_idx").on(table.outboxEventId),
  ],
);

export const notificationDeliveriesRelations = relations(notificationDeliveries, ({ one }) => ({
  organization: one(organizations, {
    fields: [notificationDeliveries.organizationId],
    references: [organizations.id],
  }),
  outboxEvent: one(outboxEvents, {
    fields: [notificationDeliveries.outboxEventId],
    references: [outboxEvents.id],
  }),
}));
