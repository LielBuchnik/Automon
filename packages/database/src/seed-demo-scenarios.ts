import { createCipheriv, createHmac, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "./client.js";
import {
  apiKeys,
  automationEnvironments,
  automations,
  automationTags,
  incidents,
  notificationChannels,
  notificationDeliveries,
  runArtifacts,
  runErrors,
  runMetrics,
  runs,
  runWarnings,
  tags,
} from "./schema/index.js";

type Db = Database["db"];

function hashApiKeySecret(pepper: string, keyId: string, secret: string): string {
  return createHmac("sha256", pepper).update(`${keyId}:${secret}`).digest("hex");
}

function encryptSecret(plaintext: string, keyMaterial: string): string {
  const key = Buffer.from(keyMaterial.trim(), "hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${ciphertext.toString("base64")}:${tag.toString("base64")}`;
}

/**
 * Development-only showcase data for screenshots and demos.
 * Idempotent by automation slug / delivery idempotency key. Safe to re-run.
 * Never logs API key plaintext.
 */
export async function seedDemoScenarios(
  db: Db,
  args: {
    organizationId: string;
    adminUserId: string;
    productionEnvironmentId: string;
    teamId: string | null;
    apiKeyPepper: string;
    notificationEncryptionKey: string;
  },
): Promise<void> {
  const now = Date.now();
  const scenarios = [
    {
      name: "Billing reconciliation",
      slug: "demo-billing-healthy",
      health: "healthy" as const,
      category: "billing" as const,
      tag: "demo-healthy",
      intervalSeconds: 3600,
      lastOffsetMs: 10 * 60_000,
      status: "success" as const,
      openIncident: false,
    },
    {
      name: "Catalog sync (warnings)",
      slug: "demo-catalog-warning",
      health: "warning" as const,
      category: "etl" as const,
      tag: "demo-warning",
      intervalSeconds: 1800,
      lastOffsetMs: 5 * 60_000,
      status: "warning" as const,
      openIncident: false,
    },
    {
      name: "Payment capture",
      slug: "demo-payments-failing",
      health: "failing" as const,
      category: "billing" as const,
      tag: "demo-failing",
      intervalSeconds: 900,
      lastOffsetMs: 3 * 60_000,
      status: "failure" as const,
      openIncident: true,
      incidentType: "failure" as const,
    },
    {
      name: "Warehouse extract",
      slug: "demo-warehouse-delayed",
      health: "delayed" as const,
      category: "etl" as const,
      tag: "demo-delayed",
      intervalSeconds: 600,
      lastOffsetMs: 12 * 60_000,
      status: "success" as const,
      openIncident: false,
    },
    {
      name: "Nightly validation",
      slug: "demo-nightly-missing",
      health: "missing" as const,
      category: "data-validation" as const,
      tag: "demo-missing",
      intervalSeconds: 300,
      lastOffsetMs: 30 * 60_000,
      status: "success" as const,
      openIncident: true,
      incidentType: "missing" as const,
    },
    {
      name: "Ledger export (recovered)",
      slug: "demo-ledger-recovered",
      health: "healthy" as const,
      category: "etl" as const,
      tag: "demo-recovered",
      intervalSeconds: 1200,
      lastOffsetMs: 2 * 60_000,
      status: "success" as const,
      openIncident: false,
      resolvedIncident: true,
    },
  ];

  for (const scenario of scenarios) {
    let automation = await db.query.automations.findFirst({
      where: and(
        eq(automations.organizationId, args.organizationId),
        eq(automations.slug, scenario.slug),
        isNull(automations.deletedAt),
      ),
    });

    if (!automation) {
      const [created] = await db
        .insert(automations)
        .values({
          organizationId: args.organizationId,
          name: scenario.name,
          slug: scenario.slug,
          description: `Demo scenario: ${scenario.tag}`,
          category: scenario.category,
          enabled: true,
          primaryOwnerId: args.adminUserId,
          teamId: args.teamId,
        })
        .returning();
      automation = created!;
    }

    let ae = await db.query.automationEnvironments.findFirst({
      where: and(
        eq(automationEnvironments.organizationId, args.organizationId),
        eq(automationEnvironments.automationId, automation.id),
        eq(automationEnvironments.environmentId, args.productionEnvironmentId),
      ),
    });

    const lastReportAt = new Date(now - scenario.lastOffsetMs);
    const nextExpectedAt = new Date(lastReportAt.getTime() + scenario.intervalSeconds * 1000);
    const missingAt = new Date(nextExpectedAt.getTime() + 60_000);

    if (!ae) {
      const [createdAe] = await db
        .insert(automationEnvironments)
        .values({
          organizationId: args.organizationId,
          automationId: automation.id,
          environmentId: args.productionEnvironmentId,
          monitoringEnabled: true,
          intervalSeconds: scenario.intervalSeconds,
          gracePeriodSeconds: 60,
          timezone: "UTC",
          currentHealth: scenario.health,
          lastReportAt,
          nextExpectedAt,
          missingAt,
        })
        .returning();
      ae = createdAe!;
    } else {
      await db
        .update(automationEnvironments)
        .set({
          currentHealth: scenario.health,
          lastReportAt,
          nextExpectedAt,
          missingAt,
          intervalSeconds: scenario.intervalSeconds,
        })
        .where(eq(automationEnvironments.id, ae.id));
    }

    let tag = await db.query.tags.findFirst({
      where: and(eq(tags.organizationId, args.organizationId), eq(tags.name, scenario.tag)),
    });
    if (!tag) {
      const [createdTag] = await db
        .insert(tags)
        .values({
          organizationId: args.organizationId,
          name: scenario.tag,
          slug: scenario.tag,
        })
        .returning();
      tag = createdTag!;
    }
    const existingLink = await db.query.automationTags.findFirst({
      where: and(
        eq(automationTags.organizationId, args.organizationId),
        eq(automationTags.automationId, automation.id),
        eq(automationTags.tagId, tag.id),
      ),
    });
    if (!existingLink) {
      await db.insert(automationTags).values({
        organizationId: args.organizationId,
        automationId: automation.id,
        tagId: tag.id,
      });
    }

    let apiKey = await db.query.apiKeys.findFirst({
      where: and(
        eq(apiKeys.organizationId, args.organizationId),
        eq(apiKeys.automationEnvironmentId, ae.id),
        eq(apiKeys.name, `demo-${scenario.slug}`),
      ),
    });
    if (!apiKey) {
      const keyId = randomBytes(16).toString("hex");
      const secret = randomBytes(32).toString("hex");
      const [createdKey] = await db
        .insert(apiKeys)
        .values({
          organizationId: args.organizationId,
          keyId,
          secretHash: hashApiKeySecret(args.apiKeyPepper, keyId, secret),
          name: `demo-${scenario.slug}`,
          automationId: automation.id,
          environmentId: args.productionEnvironmentId,
          automationEnvironmentId: ae.id,
          permissions: ["reports:write"],
          createdBy: args.adminUserId,
        })
        .returning();
      apiKey = createdKey!;
    }

    const externalRunId = `demo-${scenario.slug}-latest`;
    let run = await db.query.runs.findFirst({
      where: and(
        eq(runs.organizationId, args.organizationId),
        eq(runs.automationEnvironmentId, ae.id),
        eq(runs.externalRunId, externalRunId),
      ),
    });

    if (!run) {
      const [createdRun] = await db
        .insert(runs)
        .values({
          organizationId: args.organizationId,
          automationId: automation.id,
          environmentId: args.productionEnvironmentId,
          automationEnvironmentId: ae.id,
          apiKeyId: apiKey.id,
          externalRunId,
          status: scenario.status,
          severity:
            scenario.status === "failure"
              ? "high"
              : scenario.status === "warning"
                ? "medium"
                : null,
          message:
            scenario.status === "failure"
              ? "Demo failure: payment capture rejected"
              : scenario.status === "warning"
                ? "Demo warning: partial catalog drift"
                : "Demo success report",
          summary: `Seeded ${scenario.tag} scenario`,
          receivedAt: lastReportAt,
          effectiveReportAt: lastReportAt,
          payload: {
            demo: true,
            scenario: scenario.slug,
            rowsProcessed: 1000,
          },
          metadata: {
            owner: "platform",
            seed: true,
          },
          source: {
            system: "seed",
            artifactUrl: "https://example.com/artifacts/demo-report.json",
          },
          durationMs: 12_500,
        })
        .returning();
      run = createdRun!;

      await db.insert(runMetrics).values([
        {
          organizationId: args.organizationId,
          runId: run.id,
          name: "checked",
          numericValue: 1000,
          unit: "rows",
        },
        {
          organizationId: args.organizationId,
          runId: run.id,
          name: "failed",
          numericValue: scenario.status === "failure" ? 12 : 0,
          unit: "rows",
        },
      ]);

      if (scenario.status === "failure") {
        await db.insert(runErrors).values({
          organizationId: args.organizationId,
          runId: run.id,
          code: "CAPTURE_REJECTED",
          message: "Issuer declined a subset of authorizations",
          errorCount: 12,
          details: { sampleId: "txn_demo_1" },
        });
      }

      if (scenario.status === "warning") {
        await db.insert(runWarnings).values({
          organizationId: args.organizationId,
          runId: run.id,
          code: "CATALOG_DRIFT",
          message: "3 SKUs missing expected attributes",
          warningCount: 3,
          details: { skus: ["sku-a", "sku-b", "sku-c"] },
        });
      }

      await db.insert(runArtifacts).values({
        organizationId: args.organizationId,
        runId: run.id,
        name: "report.json",
        type: "application/json",
        url: "https://example.com/artifacts/demo-report.json",
        metadata: { seeded: true },
      });
    }

    if (scenario.openIncident) {
      const incidentType = scenario.incidentType ?? "missing";
      const existingIncident = await db.query.incidents.findFirst({
        where: and(
          eq(incidents.organizationId, args.organizationId),
          eq(incidents.automationEnvironmentId, ae.id),
          eq(incidents.incidentType, incidentType),
        ),
      });
      if (!existingIncident || existingIncident.status === "resolved") {
        await db.insert(incidents).values({
          organizationId: args.organizationId,
          automationEnvironmentId: ae.id,
          incidentType,
          status: "open",
          severity: incidentType === "failure" ? "high" : "medium",
          title:
            incidentType === "failure"
              ? "Automation reported failure"
              : "Automation report missing",
          openedAt: new Date(now - 15 * 60_000),
        });
      }
    }

    if ("resolvedIncident" in scenario && scenario.resolvedIncident) {
      const existingResolved = await db.query.incidents.findFirst({
        where: and(
          eq(incidents.organizationId, args.organizationId),
          eq(incidents.automationEnvironmentId, ae.id),
          eq(incidents.incidentType, "missing"),
          eq(incidents.status, "resolved"),
        ),
      });
      if (!existingResolved) {
        await db.insert(incidents).values({
          organizationId: args.organizationId,
          automationEnvironmentId: ae.id,
          incidentType: "missing",
          status: "resolved",
          severity: "medium",
          title: "Automation report missing",
          openedAt: new Date(now - 2 * 3600_000),
          resolvedAt: new Date(now - 30 * 60_000),
        });
      }
    }
  }

  // Demo webhook channel + delivery history (encrypted config; example.com is non-sensitive).
  let channel = await db.query.notificationChannels.findFirst({
    where: and(
      eq(notificationChannels.organizationId, args.organizationId),
      eq(notificationChannels.name, "Demo webhook"),
      isNull(notificationChannels.deletedAt),
    ),
  });
  if (!channel) {
    if (!/^[0-9a-fA-F]{64}$/.test(args.notificationEncryptionKey.trim())) {
      throw new Error("Demo seed requires NOTIFICATION_ENCRYPTION_KEY as 64 hex chars");
    }
    const encrypted = encryptSecret(
      JSON.stringify({
        url: "https://example.com/automon-webhook",
        signingSecret: "demo-signing-secret-not-for-production",
        timeoutMs: 10_000,
      }),
      args.notificationEncryptionKey,
    );
    const [createdChannel] = await db
      .insert(notificationChannels)
      .values({
        organizationId: args.organizationId,
        type: "webhook",
        name: "Demo webhook",
        enabled: true,
        configurationEncrypted: encrypted,
        createdBy: args.adminUserId,
        lastTestedAt: new Date(now - 3600_000),
        lastTestStatus: "success",
      })
      .returning();
    channel = createdChannel!;
  }

  const deliveryKey = "seed:demo-webhook-delivery:missing";
  const existingDelivery = await db.query.notificationDeliveries.findFirst({
    where: eq(notificationDeliveries.idempotencyKey, deliveryKey),
  });
  if (!existingDelivery) {
    await db.insert(notificationDeliveries).values({
      organizationId: args.organizationId,
      channelId: channel.id,
      deliveryType: "webhook",
      status: "delivered",
      attemptCount: 1,
      lastAttemptAt: new Date(now - 20 * 60_000),
      deliveredAt: new Date(now - 20 * 60_000),
      responseStatus: 200,
      responseExcerpt: "ok",
      idempotencyKey: deliveryKey,
      payload: {
        eventType: "automation.missing",
        automationSlug: "demo-nightly-missing",
        demo: true,
      },
    });
  }
}
