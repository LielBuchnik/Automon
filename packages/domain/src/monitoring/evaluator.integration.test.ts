import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import { loadEnv } from "@automon/config";
import {
  automationEnvironments,
  createDb,
  environments,
  incidentEvents,
  incidents,
  maintenanceWindows,
  notificationDeliveries,
  organizationMemberships,
  organizations,
  outboxEvents,
  user,
  type Database,
} from "@automon/database";
import { createApiKey } from "../api-keys/service.js";
import { createAutomation, type Actor } from "../automations/service.js";
import { acknowledgeIncident, findActiveIncident } from "../incidents/service.js";
import { deliverNotificationFromOutbox } from "../notifications/deliver.js";
import { dispatchOutboxBatch } from "../outbox/dispatch.js";
import { authenticateApiKey, ingestReport, type ReportLimits } from "../reports/ingest.js";
import { evaluateMonitoringBatch } from "./evaluator.js";

function canConnectToDatabase(): boolean {
  try {
    loadEnv();
    return true;
  } catch {
    return false;
  }
}

const hasDatabase = canConnectToDatabase();

describe.skipIf(!hasDatabase)("monitoring evaluator integration", () => {
  let database: Database;
  let pepper: string;
  let admin: Actor;
  let member: Actor;
  let viewer: Actor;
  let otherAdmin: Actor;
  let environmentId: string;
  let automationSlug: string;
  let automationEnvironmentId: string;
  let fullKey: string;
  let limits: ReportLimits;

  beforeAll(async () => {
    const env = loadEnv();
    pepper = env.API_KEY_PEPPER;
    limits = {
      maxMetrics: env.REPORT_MAX_METRICS,
      maxErrors: env.REPORT_MAX_ERRORS,
      maxWarnings: env.REPORT_MAX_WARNINGS,
      maxArtifacts: env.REPORT_MAX_ARTIFACTS,
      maxJsonDepth: env.REPORT_MAX_JSON_DEPTH,
    };
    database = createDb(env.DATABASE_URL);
    const db = database.db;
    const suffix = randomUUID().slice(0, 8);

    const [org] = await db
      .insert(organizations)
      .values({ name: `Eval Org ${suffix}`, slug: `eval-org-${suffix}` })
      .returning();
    const [orgB] = await db
      .insert(organizations)
      .values({ name: `Eval Org B ${suffix}`, slug: `eval-org-b-${suffix}` })
      .returning();

    async function createUser(name: string, email: string) {
      const [created] = await db
        .insert(user)
        .values({
          id: randomUUID(),
          name,
          email,
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();
      return created!;
    }

    const adminUser = await createUser("Admin", `admin-eval-${suffix}@test.local`);
    const memberUser = await createUser("Member", `member-eval-${suffix}@test.local`);
    const viewerUser = await createUser("Viewer", `viewer-eval-${suffix}@test.local`);
    const otherUser = await createUser("Other", `other-eval-${suffix}@test.local`);

    await db.insert(organizationMemberships).values([
      { organizationId: org!.id, userId: adminUser.id, role: "admin" },
      { organizationId: org!.id, userId: memberUser.id, role: "member" },
      { organizationId: org!.id, userId: viewerUser.id, role: "viewer" },
      { organizationId: orgB!.id, userId: otherUser.id, role: "admin" },
    ]);

    const [environment] = await db
      .insert(environments)
      .values({
        organizationId: org!.id,
        name: "Production",
        slug: "production",
        isProduction: true,
      })
      .returning();
    environmentId = environment!.id;

    admin = { userId: adminUser.id, organizationId: org!.id, role: "admin" };
    member = { userId: memberUser.id, organizationId: org!.id, role: "member" };
    viewer = { userId: viewerUser.id, organizationId: org!.id, role: "viewer" };
    otherAdmin = { userId: otherUser.id, organizationId: orgB!.id, role: "admin" };

    automationSlug = `eval-auto-${suffix}`;
    await createAutomation(db, admin, {
      name: "Eval Automation",
      slug: automationSlug,
      description: "",
      category: "etl",
      primaryOwnerId: admin.userId,
      tags: [],
      enabled: true,
      environmentId,
      monitoringEnabled: true,
      intervalValue: 1,
      intervalUnit: "minutes",
      gracePeriodSeconds: 60,
      timezone: "UTC",
    });

    const autoEnv = await db.query.automationEnvironments.findFirst({
      where: eq(automationEnvironments.organizationId, org!.id),
      with: { automation: true },
    });
    automationEnvironmentId = autoEnv!.id;

    const key = await createApiKey(
      db,
      admin,
      { name: "eval-key", automationSlug, environmentId },
      pepper,
    );
    fullKey = key.fullKey;
  });

  afterAll(async () => {
    await database.close();
  });

  async function report(
    status: "success" | "warning" | "failure",
    externalRunId: string,
    now: Date,
    extra: { finishedAt?: string } = {},
  ) {
    const apiKey = await authenticateApiKey(database.db, pepper, `Bearer ${fullKey}`);
    return ingestReport(
      database.db,
      apiKey,
      {
        schemaVersion: 1,
        externalRunId,
        status,
        message: `${status} report`,
        metrics: { n: 1 },
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
        finishedAt: extra.finishedAt,
      },
      limits,
      { now },
    );
  }

  it("marks delayed then missing with exactly one active incident under concurrency", async () => {
    const base = new Date("2026-08-01T12:00:00.000Z");
    await report("success", `ok-${randomUUID()}`, base);

    const delayedAt = new Date(base.getTime() + 61_000);
    const delayedStats = await evaluateMonitoringBatch(database.db, { now: delayedAt });
    expect(delayedStats.delayed).toBeGreaterThanOrEqual(1);

    const [envAfterDelayed] = await database.db
      .select()
      .from(automationEnvironments)
      .where(eq(automationEnvironments.id, automationEnvironmentId));
    expect(envAfterDelayed?.currentHealth).toBe("delayed");

    const againDelayed = await evaluateMonitoringBatch(database.db, { now: delayedAt });
    expect(againDelayed.delayed).toBe(0);

    const missingAt = new Date(base.getTime() + 121_000);
    await Promise.all([
      evaluateMonitoringBatch(database.db, { now: missingAt }),
      evaluateMonitoringBatch(database.db, { now: missingAt }),
    ]);

    const [activeCount] = await database.db
      .select({ value: count() })
      .from(incidents)
      .where(
        and(
          eq(incidents.automationEnvironmentId, automationEnvironmentId),
          eq(incidents.incidentType, "missing"),
          inArray(incidents.status, ["open", "acknowledged", "investigating", "monitoring"]),
        ),
      );
    expect(activeCount?.value).toBe(1);

    const [envMissing] = await database.db
      .select()
      .from(automationEnvironments)
      .where(eq(automationEnvironments.id, automationEnvironmentId));
    expect(envMissing?.currentHealth).toBe("missing");
  });

  it("outbox publish retries after enqueue failure; deliveries are idempotent", async () => {
    const failStats = await dispatchOutboxBatch(
      database.db,
      async () => {
        throw new Error("enqueue failed");
      },
      { batchSize: 3 },
    );
    expect(failStats.failed).toBeGreaterThanOrEqual(1);

    const failedRows = await database.db
      .select()
      .from(outboxEvents)
      .where(
        and(
          eq(outboxEvents.organizationId, admin.organizationId),
          isNull(outboxEvents.publishedAt),
          sql`${outboxEvents.attemptCount} > 0`,
        ),
      )
      .limit(1);
    expect(failedRows.length).toBe(1);

    const stats = await dispatchOutboxBatch(
      database.db,
      async (event) => {
        await deliverNotificationFromOutbox(database.db, { outboxEventId: event.eventId });
      },
      { batchSize: 200 },
    );
    expect(stats.published).toBeGreaterThanOrEqual(1);

    const published = (
      await database.db
        .select()
        .from(outboxEvents)
        .where(eq(outboxEvents.organizationId, admin.organizationId))
    ).find((row) => row.publishedAt);
    expect(published).toBeTruthy();

    // Without matching alert rules, delivery is skipped (no webhook send).
    const first = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: published!.id,
      encryptionKey: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      nodeEnv: "test",
      allowPrivate: true,
    });
    const second = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: published!.id,
      encryptionKey: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      nodeEnv: "test",
      allowPrivate: true,
    });
    expect(first.status).toBe("skipped");
    expect(second.status).toBe("skipped");
    expect(first.deliveryIds).toEqual([]);
    expect(second.deliveryIds).toEqual([]);

    const [deliveryCount] = await database.db
      .select({ value: count() })
      .from(notificationDeliveries)
      .where(eq(notificationDeliveries.outboxEventId, published!.id));
    expect(deliveryCount?.value).toBe(0);
  }, 30_000);

  it("success after missing recovers; historical/duplicate do not resolve", async () => {
    const active = await findActiveIncident(
      database.db,
      admin.organizationId,
      automationEnvironmentId,
      "missing",
    );
    expect(active).toBeTruthy();

    const historicalExternalId = `hist-${randomUUID()}`;
    const historical = await report(
      "success",
      historicalExternalId,
      new Date("2026-08-01T13:00:00.000Z"),
      { finishedAt: "2026-08-01T11:00:00.000Z" },
    );
    expect(historical.health).toBe("missing");

    const stillActive = await findActiveIncident(
      database.db,
      admin.organizationId,
      automationEnvironmentId,
      "missing",
    );
    expect(stillActive?.id).toBe(active!.id);

    const apiKey = await authenticateApiKey(database.db, pepper, `Bearer ${fullKey}`);
    const dupSecond = await ingestReport(
      database.db,
      apiKey,
      {
        schemaVersion: 1,
        externalRunId: historicalExternalId,
        status: "success",
        message: "dup",
        metrics: {},
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
      { now: new Date("2026-08-01T13:03:00.000Z") },
    );
    expect(dupSecond.duplicate).toBe(true);
    expect(dupSecond.health).toBe("missing");

    const recovered = await report(
      "success",
      `recover-${randomUUID()}`,
      new Date("2026-08-01T13:10:00.000Z"),
    );
    expect(recovered.health).toBe("healthy");

    const after = await findActiveIncident(
      database.db,
      admin.organizationId,
      automationEnvironmentId,
      "missing",
    );
    expect(after).toBeUndefined();

    const events = await database.db
      .select()
      .from(incidentEvents)
      .where(eq(incidentEvents.incidentId, active!.id));
    expect(events.some((e) => e.eventType === "reporting.recovered")).toBe(true);
  });

  it("member acknowledges; viewer cannot; cross-org rejected", async () => {
    await report("failure", `fail-${randomUUID()}`, new Date("2026-08-01T14:00:00.000Z"));
    const failure = await findActiveIncident(
      database.db,
      admin.organizationId,
      automationEnvironmentId,
      "failure",
    );
    expect(failure).toBeTruthy();

    await expect(acknowledgeIncident(database.db, viewer, failure!.id)).rejects.toMatchObject({
      status: 403,
    });

    const acked = await acknowledgeIncident(database.db, member, failure!.id);
    expect(acked.status).toBe("acknowledged");

    await expect(acknowledgeIncident(database.db, otherAdmin, failure!.id)).rejects.toMatchObject({
      status: 404,
    });
  });

  it("maintenance suppresses missing; ending recalculates to missing", async () => {
    const suffix = randomUUID().slice(0, 8);
    const slug = `maint-${suffix}`;
    await createAutomation(database.db, admin, {
      name: "Maint Automation",
      slug,
      description: "",
      category: "etl",
      primaryOwnerId: admin.userId,
      tags: [],
      enabled: true,
      environmentId,
      monitoringEnabled: true,
      intervalValue: 1,
      intervalUnit: "minutes",
      gracePeriodSeconds: 60,
      timezone: "UTC",
    });

    const all = await database.db.query.automationEnvironments.findMany({
      where: eq(automationEnvironments.organizationId, admin.organizationId),
      with: { automation: true },
    });
    const target = all.find((row) => row.automation.slug === slug)!;
    const key = await createApiKey(
      database.db,
      admin,
      { name: `maint-key-${suffix}`, automationSlug: slug, environmentId },
      pepper,
    );
    const apiKey = await authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`);
    const base = new Date("2026-08-01T15:00:00.000Z");
    await ingestReport(
      database.db,
      apiKey,
      {
        schemaVersion: 1,
        externalRunId: `maint-ok-${suffix}`,
        status: "success",
        message: "ok",
        metrics: {},
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
      { now: base },
    );

    await database.db.insert(maintenanceWindows).values({
      organizationId: admin.organizationId,
      automationEnvironmentId: target.id,
      startsAt: new Date("2026-08-01T15:00:30.000Z"),
      endsAt: new Date("2026-08-01T16:00:00.000Z"),
      reason: "planned",
    });

    await evaluateMonitoringBatch(database.db, {
      now: new Date("2026-08-01T15:05:00.000Z"),
    });
    const [duringEnv] = await database.db
      .select()
      .from(automationEnvironments)
      .where(eq(automationEnvironments.id, target.id));
    expect(duringEnv?.currentHealth).toBe("maintenance");
    expect(
      await findActiveIncident(database.db, admin.organizationId, target.id, "missing"),
    ).toBeUndefined();

    await evaluateMonitoringBatch(database.db, {
      now: new Date("2026-08-01T16:05:00.000Z"),
    });
    const [afterEnv] = await database.db
      .select()
      .from(automationEnvironments)
      .where(eq(automationEnvironments.id, target.id));
    expect(afterEnv?.currentHealth).toBe("missing");
  });

  it("disabled monitoring resolves active missing", async () => {
    await database.db
      .update(automationEnvironments)
      .set({
        monitoringEnabled: false,
        currentHealth: "missing",
        updatedAt: new Date(),
      })
      .where(eq(automationEnvironments.id, automationEnvironmentId));

    const existing = await findActiveIncident(
      database.db,
      admin.organizationId,
      automationEnvironmentId,
      "missing",
    );
    if (!existing) {
      await database.db.insert(incidents).values({
        organizationId: admin.organizationId,
        automationEnvironmentId,
        incidentType: "missing",
        status: "open",
        severity: "high",
        title: "Missing for disable test",
      });
    }

    await evaluateMonitoringBatch(database.db, { now: new Date("2026-08-01T17:00:00.000Z") });
    expect(
      await findActiveIncident(
        database.db,
        admin.organizationId,
        automationEnvironmentId,
        "missing",
      ),
    ).toBeUndefined();

    const [env] = await database.db
      .select()
      .from(automationEnvironments)
      .where(eq(automationEnvironments.id, automationEnvironmentId));
    expect(env?.currentHealth).toBe("disabled");
  });
});
