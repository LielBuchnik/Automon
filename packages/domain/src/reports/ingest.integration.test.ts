import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, count, eq } from "drizzle-orm";
import { loadEnv } from "@automon/config";
import {
  apiKeys,
  createDb,
  environments,
  organizationMemberships,
  organizations,
  outboxEvents,
  runs,
  user,
  type Database,
} from "@automon/database";
import { createApiKey } from "../api-keys/service.js";
import { createAutomation, type Actor } from "../automations/service.js";
import { authenticateApiKey, ingestReport } from "./ingest.js";
import { DomainError } from "../errors.js";

function canConnectToDatabase(): boolean {
  try {
    loadEnv();
    return true;
  } catch {
    return false;
  }
}

const hasDatabase = canConnectToDatabase();

describe.skipIf(!hasDatabase)("report ingestion integration", () => {
  let database: Database;
  let pepper: string;
  let admin: Actor;
  let member: Actor;
  let viewer: Actor;
  let environmentId: string;
  let automationSlug: string;
  let limits: {
    maxMetrics: number;
    maxErrors: number;
    maxWarnings: number;
    maxArtifacts: number;
    maxJsonDepth: number;
  };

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
      .values({ name: `Ingest Org ${suffix}`, slug: `ingest-org-${suffix}` })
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

    const adminUser = await createUser("Admin", `admin-ingest-${suffix}@test.local`);
    const memberUser = await createUser("Member", `member-ingest-${suffix}@test.local`);
    const viewerUser = await createUser("Viewer", `viewer-ingest-${suffix}@test.local`);

    await db.insert(organizationMemberships).values([
      { organizationId: org!.id, userId: adminUser.id, role: "admin" },
      { organizationId: org!.id, userId: memberUser.id, role: "member" },
      { organizationId: org!.id, userId: viewerUser.id, role: "viewer" },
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

    automationSlug = `ingest-auto-${suffix}`;
    await createAutomation(db, admin, {
      name: "Ingest Automation",
      slug: automationSlug,
      description: "",
      category: "etl",
      primaryOwnerId: admin.userId,
      tags: [],
      enabled: true,
      environmentId,
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes",
      gracePeriodSeconds: 300,
      timezone: "UTC",
    });
  });

  afterAll(async () => {
    await database.close();
  });

  it("admin creates API key; member/viewer cannot; secret not stored", async () => {
    const created = await createApiKey(
      database.db,
      admin,
      {
        name: "Primary key",
        automationSlug,
        environmentId,
      },
      pepper,
    );
    expect(created.fullKey.startsWith("am_live_")).toBe(true);

    await expect(
      createApiKey(
        database.db,
        member,
        { name: "Member key", automationSlug, environmentId },
        pepper,
      ),
    ).rejects.toMatchObject({ status: 403 });

    await expect(
      createApiKey(
        database.db,
        viewer,
        { name: "Viewer key", automationSlug, environmentId },
        pepper,
      ),
    ).rejects.toMatchObject({ status: 403 });

    const stored = await database.db.query.apiKeys.findFirst({
      where: eq(apiKeys.keyId, created.keyId),
    });
    expect(stored?.secretHash).toBeTruthy();
    expect(JSON.stringify(stored)).not.toContain(created.fullKey.split("_").at(-1));
  });

  it("ingests success/warning/failure and updates health/deadlines/outbox", async () => {
    const key = await createApiKey(
      database.db,
      admin,
      { name: `Key ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    const auth = await authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`);

    const success = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "success",
        message: "ok",
        externalRunId: `success-${randomUUID()}`,
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    expect(success.duplicate).toBe(false);
    expect(success.health).toBe("healthy");
    expect(success.nextExpectedAt).toBeTruthy();
    expect(success.missingAt).toBeTruthy();

    const warning = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "warning",
        message: "partial",
        externalRunId: `warning-${randomUUID()}`,
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    expect(warning.health).toBe("warning");

    const failure = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "failure",
        message: "failed",
        externalRunId: `failure-${randomUUID()}`,
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    expect(failure.health).toBe("failing");

    const [outboxCount] = await database.db
      .select({ value: count() })
      .from(outboxEvents)
      .where(eq(outboxEvents.organizationId, admin.organizationId));
    expect((outboxCount?.value ?? 0) > 0).toBe(true);
  });

  it("rejects invalid/expired/revoked keys with 401", async () => {
    await expect(
      authenticateApiKey(database.db, pepper, "Bearer am_live_bad"),
    ).rejects.toMatchObject({ status: 401 });

    const key = await createApiKey(
      database.db,
      admin,
      { name: `Expire ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    await database.db
      .update(apiKeys)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(apiKeys.keyId, key.keyId));
    await expect(
      authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`),
    ).rejects.toMatchObject({ status: 401 });

    const revoked = await createApiKey(
      database.db,
      admin,
      { name: `Revoke ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    await database.db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(eq(apiKeys.keyId, revoked.keyId));
    await expect(
      authenticateApiKey(database.db, pepper, `Bearer ${revoked.fullKey}`),
    ).rejects.toMatchObject({ status: 401 });
  });

  it("returns duplicate for same externalRunId without duplicate outbox", async () => {
    const key = await createApiKey(
      database.db,
      admin,
      { name: `Dup ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    const auth = await authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`);
    const externalRunId = `dup-${randomUUID()}`;
    const first = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "success",
        message: "first",
        externalRunId,
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    const before = await database.db
      .select({ value: count() })
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, first.runId));

    const second = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "success",
        message: "second",
        externalRunId,
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    expect(second.duplicate).toBe(true);
    expect(second.runId).toBe(first.runId);

    const after = await database.db
      .select({ value: count() })
      .from(outboxEvents)
      .where(eq(outboxEvents.aggregateId, first.runId));
    expect(after[0]?.value).toBe(before[0]?.value);

    const runRows = await database.db
      .select({ value: count() })
      .from(runs)
      .where(
        and(eq(runs.organizationId, admin.organizationId), eq(runs.externalRunId, externalRunId)),
      );
    expect(runRows[0]?.value).toBe(1);
  });

  it("handles concurrent duplicate submissions safely", async () => {
    const key = await createApiKey(
      database.db,
      admin,
      { name: `Conc ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    const auth = await authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`);
    const externalRunId = `conc-${randomUUID()}`;
    const payload = {
      schemaVersion: 1 as const,
      status: "success" as const,
      message: "concurrent",
      externalRunId,
      errors: [],
      warnings: [],
      artifacts: [],
      payload: {},
      metadata: {},
    };

    const results = await Promise.all([
      ingestReport(database.db, auth, payload, limits),
      ingestReport(database.db, auth, payload, limits),
      ingestReport(database.db, auth, payload, limits),
    ]);

    const runIds = new Set(results.map((result) => result.runId));
    expect(runIds.size).toBe(1);
    const runRows = await database.db
      .select({ value: count() })
      .from(runs)
      .where(
        and(eq(runs.organizationId, admin.organizationId), eq(runs.externalRunId, externalRunId)),
      );
    expect(runRows[0]?.value).toBe(1);
  });

  it("does not trust future client timestamps for ordering", async () => {
    const key = await createApiKey(
      database.db,
      admin,
      { name: `Future ${randomUUID().slice(0, 6)}`, automationSlug, environmentId },
      pepper,
    );
    const auth = await authenticateApiKey(database.db, pepper, `Bearer ${key.fullKey}`);
    const result = await ingestReport(
      database.db,
      auth,
      {
        schemaVersion: 1,
        status: "success",
        message: "future client",
        externalRunId: `future-${randomUUID()}`,
        startedAt: "2099-01-01T00:00:00.000Z",
        finishedAt: "2099-01-01T00:10:00.000Z",
        errors: [],
        warnings: [],
        artifacts: [],
        payload: {},
        metadata: {},
      },
      limits,
    );
    expect(new Date(result.receivedAt!).getUTCFullYear()).toBeLessThan(2099);
  });

  it("surfaces DomainError for auth failures", async () => {
    try {
      await authenticateApiKey(database.db, pepper, undefined);
      expect.fail("should throw");
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).status).toBe(401);
      expect((error as DomainError).message).toBe("Invalid API key");
    }
  });
});
