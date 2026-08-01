import { createServer, type IncomingMessage, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { loadEnv } from "@automon/config";
import {
  apiKeys,
  auditLogs,
  createDb,
  environments,
  notificationChannels,
  notificationDeliveries,
  organizationMemberships,
  organizations,
  outboxEvents,
  runs,
  user,
  type Database,
} from "@automon/database";
import { createApiKey } from "../api-keys/service.js";
import { rotateApiKey, revokeApiKey } from "../api-keys/lifecycle.js";
import { createAutomation, type Actor } from "../automations/service.js";
import { DomainError } from "../errors.js";
import { addMemberByEmail, removeMember, updateMemberRole } from "../orgs/members.js";
import { retentionCutoff, updateOrganizationSettings } from "../orgs/settings.js";
import { runRetentionCleanup } from "../retention/cleanup.js";
import { authenticateApiKey } from "../reports/ingest.js";
import { createAlertRule } from "./rules.js";
import { createWebhookChannel } from "./channels.js";
import { decryptWebhookConfig } from "./encrypt.js";
import { deliverNotificationFromOutbox } from "./deliver.js";
import { verifyWebhookSignature } from "./sign.js";

function canConnectToDatabase(): boolean {
  try {
    loadEnv();
    return true;
  } catch {
    return false;
  }
}

const hasDatabase = canConnectToDatabase();

type Captured = {
  headers: Record<string, string | string[] | undefined>;
  body: string;
};

describe.skipIf(!hasDatabase)("phase 6 admin integrations", () => {
  let database: Database;
  let encryptionKey: string;
  let pepper: string;
  let admin: Actor;
  let member: Actor;
  let viewer: Actor;
  let adminMembershipId: string;
  let memberMembershipId: string;
  let environmentId: string;
  let automationSlug: string;
  let automationId: string;
  let automationEnvironmentId: string;
  let fullKey: string;
  let apiKeyRowId: string;
  let receiver: Server;
  let receiverPort: number;
  let captured: Captured[] = [];

  beforeAll(async () => {
    const env = loadEnv();
    encryptionKey = env.NOTIFICATION_ENCRYPTION_KEY;
    pepper = env.API_KEY_PEPPER;
    database = createDb(env.DATABASE_URL);
    const db = database.db;
    const suffix = randomUUID().slice(0, 8);

    captured = [];
    receiver = createServer((req: IncomingMessage, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(Buffer.from(chunk)));
      req.on("end", () => {
        captured.push({
          headers: req.headers as Record<string, string | string[] | undefined>,
          body: Buffer.concat(chunks).toString("utf8"),
        });
        res.statusCode = 200;
        res.end("ok");
      });
    });
    await new Promise<void>((resolve) => {
      receiver.listen(0, "127.0.0.1", () => resolve());
    });
    const address = receiver.address();
    if (!address || typeof address === "string") throw new Error("No receiver port");
    receiverPort = address.port;

    const [org] = await db
      .insert(organizations)
      .values({ name: `P6 Org ${suffix}`, slug: `p6-org-${suffix}`, runRetentionDays: 90 })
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

    const adminUser = await createUser("Admin", `admin-p6-${suffix}@test.local`);
    const memberUser = await createUser("Member", `member-p6-${suffix}@test.local`);
    const viewerUser = await createUser("Viewer", `viewer-p6-${suffix}@test.local`);

    const memberships = await db
      .insert(organizationMemberships)
      .values([
        { organizationId: org!.id, userId: adminUser.id, role: "admin" },
        { organizationId: org!.id, userId: memberUser.id, role: "member" },
        { organizationId: org!.id, userId: viewerUser.id, role: "viewer" },
      ])
      .returning();
    adminMembershipId = memberships.find((row) => row.userId === adminUser.id)!.id;
    memberMembershipId = memberships.find((row) => row.userId === memberUser.id)!.id;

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

    automationSlug = `p6-auto-${suffix}`;
    const created = await createAutomation(db, admin, {
      name: `P6 Automation ${suffix}`,
      slug: automationSlug,
      description: "Phase 6 webhook coverage",
      category: "etl",
      primaryOwnerId: admin.userId,
      teamId: null,
      tags: [],
      enabled: true,
      environmentId,
      monitoringEnabled: true,
      intervalValue: 60,
      intervalUnit: "minutes",
      gracePeriodSeconds: 60,
      timezone: "UTC",
    });
    automationId = created.id;
    automationEnvironmentId = created.automationEnvironmentId;

    const key = await createApiKey(
      db,
      admin,
      {
        automationSlug,
        environmentId,
        name: "p6-key",
      },
      pepper,
    );
    fullKey = key.fullKey;
    apiKeyRowId = key.id;
  }, 60_000);

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      receiver.close((error) => (error ? reject(error) : resolve()));
    });
    await database.close();
  });

  const webhookEnv = () => ({
    encryptionKey,
    nodeEnv: "test",
    allowPrivate: true,
    defaultTimeoutMs: 5_000,
  });

  it("admin creates encrypted webhook channel; member/viewer cannot", async () => {
    await expect(
      createWebhookChannel(
        database.db,
        member,
        {
          name: "Blocked",
          url: `http://127.0.0.1:${receiverPort}/hook`,
          enabled: true,
        },
        webhookEnv(),
      ),
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      createWebhookChannel(
        database.db,
        viewer,
        {
          name: "Blocked",
          url: `http://127.0.0.1:${receiverPort}/hook`,
          enabled: true,
        },
        webhookEnv(),
      ),
    ).rejects.toBeInstanceOf(DomainError);

    const created = await createWebhookChannel(
      database.db,
      admin,
      {
        name: "Primary webhook",
        url: `http://127.0.0.1:${receiverPort}/hook`,
        enabled: true,
      },
      webhookEnv(),
    );
    expect(created.signingSecret.length).toBeGreaterThan(16);

    const [row] = await database.db
      .select()
      .from(notificationChannels)
      .where(eq(notificationChannels.id, created.channel.id));
    expect(row?.configurationEncrypted.includes(created.signingSecret)).toBe(false);
    expect(row?.configurationEncrypted.startsWith("v1:")).toBe(true);
  });

  it("matching alert rule delivers a signed webhook once; nonmatching skips", async () => {
    const channel = await database.db.query.notificationChannels.findFirst({
      where: and(
        eq(notificationChannels.organizationId, admin.organizationId),
        eq(notificationChannels.name, "Primary webhook"),
      ),
    });
    expect(channel).toBeTruthy();

    await createAlertRule(database.db, admin, {
      name: "Incident opened",
      channelId: channel!.id,
      eventTypes: ["incident.opened"],
      cooldownSeconds: 3600,
      sendRecovery: true,
      enabled: true,
    });

    const incidentId = randomUUID();
    const outboxId = randomUUID();
    await database.db.insert(outboxEvents).values({
      id: outboxId,
      organizationId: admin.organizationId,
      eventType: "incident.opened",
      aggregateType: "incident",
      aggregateId: incidentId,
      payload: {
        incidentId,
        automationId,
        automationEnvironmentId,
        environmentId,
      },
      idempotencyKey: `p6-incident-${outboxId}`,
      publishedAt: new Date(),
    });

    const before = captured.length;
    const first = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: outboxId,
      ...webhookEnv(),
    });
    expect(first.status).toBe("delivered");
    expect(first.deliveryIds).toHaveLength(1);
    expect(captured.length).toBe(before + 1);

    const hit = captured[captured.length - 1]!;
    const secret = decryptWebhookConfig(
      channel!.configurationEncrypted,
      encryptionKey,
    ).signingSecret;
    expect(
      verifyWebhookSignature({
        secret,
        timestamp: String(hit.headers["x-automon-timestamp"]),
        rawBody: hit.body,
        signatureHeader: String(hit.headers["x-automon-signature"]),
      }),
    ).toBe(true);

    const second = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: outboxId,
      ...webhookEnv(),
    });
    expect(second.duplicate).toBe(true);
    expect(captured.length).toBe(before + 1);

    const nonMatchId = randomUUID();
    await database.db.insert(outboxEvents).values({
      id: nonMatchId,
      organizationId: admin.organizationId,
      eventType: "run.received",
      aggregateType: "run",
      aggregateId: randomUUID(),
      payload: {},
      idempotencyKey: `p6-run-${nonMatchId}`,
      publishedAt: new Date(),
    });
    const skipped = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: nonMatchId,
      ...webhookEnv(),
    });
    expect(skipped.status).toBe("skipped");

    const cooldownEvent = randomUUID();
    await database.db.insert(outboxEvents).values({
      id: cooldownEvent,
      organizationId: admin.organizationId,
      eventType: "incident.opened",
      aggregateType: "incident",
      aggregateId: incidentId,
      payload: {
        incidentId,
        automationId,
        automationEnvironmentId,
        environmentId,
      },
      idempotencyKey: `p6-cooldown-${cooldownEvent}`,
      publishedAt: new Date(),
    });
    const cooled = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: cooldownEvent,
      ...webhookEnv(),
    });
    expect(cooled.status).toBe("skipped");
    expect(captured.length).toBe(before + 1);
  });

  it("nonretryable failure stops", async () => {
    const failServer = createServer((_req, res) => {
      res.statusCode = 400;
      res.end("bad");
    });
    await new Promise<void>((resolve) => failServer.listen(0, "127.0.0.1", () => resolve()));
    const failPort = (failServer.address() as { port: number }).port;

    const channel = await createWebhookChannel(
      database.db,
      admin,
      {
        name: "Fail webhook",
        url: `http://127.0.0.1:${failPort}/hook`,
        enabled: true,
      },
      webhookEnv(),
    );
    await createAlertRule(database.db, admin, {
      name: "Fail rule",
      channelId: channel.channel.id,
      eventTypes: ["run.failure"],
      cooldownSeconds: 0,
      sendRecovery: false,
      enabled: true,
    });

    const eventId = randomUUID();
    await database.db.insert(outboxEvents).values({
      id: eventId,
      organizationId: admin.organizationId,
      eventType: "run.failure",
      aggregateType: "run",
      aggregateId: randomUUID(),
      payload: {
        automationId,
        automationEnvironmentId,
        environmentId,
        severity: "high",
      },
      idempotencyKey: `p6-fail-${eventId}`,
      publishedAt: new Date(),
    });

    const result = await deliverNotificationFromOutbox(database.db, {
      outboxEventId: eventId,
      ...webhookEnv(),
    });
    expect(result.status).toBe("failed");
    const delivery = await database.db.query.notificationDeliveries.findFirst({
      where: eq(notificationDeliveries.outboxEventId, eventId),
    });
    expect(delivery?.status).toBe("failed");
    expect(delivery?.responseStatus).toBe(400);

    await new Promise<void>((resolve, reject) =>
      failServer.close((error) => (error ? reject(error) : resolve())),
    );
  });

  it("rotates API keys with overlap and revokes immediately", async () => {
    const rotated = await rotateApiKey(database.db, admin, apiKeyRowId, { overlap: "1h" }, pepper);
    expect(rotated.fullKey.startsWith("am_live_")).toBe(true);

    const oldAuth = await authenticateApiKey(database.db, pepper, `Bearer ${fullKey}`);
    expect(oldAuth.id).toBe(apiKeyRowId);
    const newAuth = await authenticateApiKey(database.db, pepper, `Bearer ${rotated.fullKey}`);
    expect(newAuth.id).toBe(rotated.id);

    await database.db
      .update(apiKeys)
      .set({ rotationOverlapEndsAt: new Date("2020-01-01T00:00:00.000Z") })
      .where(eq(apiKeys.id, apiKeyRowId));

    await expect(
      authenticateApiKey(database.db, pepper, `Bearer ${fullKey}`),
    ).rejects.toBeInstanceOf(DomainError);

    await revokeApiKey(database.db, admin, rotated.id);
    await expect(
      authenticateApiKey(database.db, pepper, `Bearer ${rotated.fullKey}`),
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      rotateApiKey(database.db, member, rotated.id, { overlap: "none" }, pepper),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("protects the last admin and audits role changes", async () => {
    await expect(removeMember(database.db, admin, adminMembershipId)).rejects.toBeInstanceOf(
      DomainError,
    );
    await expect(
      updateMemberRole(database.db, admin, adminMembershipId, "viewer"),
    ).rejects.toBeInstanceOf(DomainError);

    await updateMemberRole(database.db, admin, memberMembershipId, "viewer");
    const logs = await database.db
      .select()
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.organizationId, admin.organizationId),
          eq(auditLogs.action, "member.role_changed"),
        ),
      );
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toMatch(/am_live_/);
    expect(JSON.stringify(logs)).not.toMatch(/signingSecret/);

    const extraEmail = `extra-add-${randomUUID().slice(0, 6)}@test.local`;
    const [extra] = await database.db
      .insert(user)
      .values({
        id: randomUUID(),
        name: "Extra Add",
        email: extraEmail,
        emailVerified: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    await addMemberByEmail(database.db, admin, { email: extra!.email, role: "member" });
  });

  it("applies retention settings and deletes only eligible runs", async () => {
    await updateOrganizationSettings(database.db, admin, { runRetentionDays: 7 });
    const now = new Date("2026-08-01T00:00:00.000Z");
    const cutoff = retentionCutoff(now, 7);

    // Create a throwaway key for FK (runs.api_key_id is required).
    const retentionKey = await createApiKey(
      database.db,
      admin,
      {
        automationSlug,
        environmentId,
        name: "retention-key",
      },
      pepper,
    );

    await database.db.insert(runs).values([
      {
        organizationId: admin.organizationId,
        automationId,
        environmentId,
        automationEnvironmentId,
        apiKeyId: retentionKey.id,
        externalRunId: `old-${randomUUID()}`,
        status: "success",
        message: "old",
        receivedAt: new Date(cutoff.getTime() - 60_000),
        effectiveReportAt: new Date(cutoff.getTime() - 60_000),
        payload: {},
      },
      {
        organizationId: admin.organizationId,
        automationId,
        environmentId,
        automationEnvironmentId,
        apiKeyId: retentionKey.id,
        externalRunId: `new-${randomUUID()}`,
        status: "success",
        message: "new",
        receivedAt: now,
        effectiveReportAt: now,
        payload: {},
      },
    ]);

    const stats = await runRetentionCleanup(database.db, {
      organizationId: admin.organizationId,
      now,
      batchSize: 50,
    });
    expect(stats.runsDeleted).toBeGreaterThanOrEqual(1);

    const remaining = await database.db
      .select()
      .from(runs)
      .where(eq(runs.organizationId, admin.organizationId));
    expect(remaining.every((row) => row.receivedAt.getTime() >= cutoff.getTime())).toBe(true);
  });
});
