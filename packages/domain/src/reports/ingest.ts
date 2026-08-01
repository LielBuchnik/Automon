import { and, eq, sql } from "drizzle-orm";
import type { CreateReportInput } from "@automon/contracts";
import {
  apiKeys,
  automationEnvironments,
  automations,
  environments,
  outboxEvents,
  runArtifacts,
  runErrors,
  runMetrics,
  runs,
  runWarnings,
  type Database,
} from "@automon/database";
import { outboxIdempotencyKey, parseApiKeyToken, verifyApiKeySecret } from "../api-keys/crypto.js";
import { unauthorized, unprocessable } from "../errors.js";
import { openOrReuseIncident, resolveActiveIncident } from "../incidents/service.js";
import {
  assertJsonDepth,
  calculateDeadlines,
  mapStatusToHealth,
  normalizeMetrics,
} from "./health.js";

type Db = Database["db"];

export type ReportLimits = {
  maxMetrics: number;
  maxErrors: number;
  maxWarnings: number;
  maxArtifacts: number;
  maxJsonDepth: number;
};

export type AuthenticatedApiKey = {
  id: string;
  keyId: string;
  organizationId: string;
  automationId: string;
  environmentId: string;
  automationEnvironmentId: string;
  permissions: string[];
  lastUsedAt: Date | null;
};

export type IngestReportResult = {
  runId: string;
  duplicate: boolean;
  status?: CreateReportInput["status"];
  receivedAt?: string;
  automation?: string;
  environment?: string;
  health?: string;
  nextExpectedAt?: string | null;
  missingAt?: string | null;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function authenticateApiKey(
  db: Db,
  pepper: string,
  authorizationHeader: string | undefined,
): Promise<AuthenticatedApiKey> {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    throw unauthorized();
  }
  const token = authorizationHeader.slice("Bearer ".length).trim();
  const parsed = parseApiKeyToken(token);
  if (!parsed) {
    throw unauthorized();
  }

  const key = await db.query.apiKeys.findFirst({
    where: eq(apiKeys.keyId, parsed.keyId),
  });

  // Generic failures only — do not reveal whether keyId exists.
  if (!key || !verifyApiKeySecret(pepper, parsed.keyId, parsed.secret, key.secretHash)) {
    throw unauthorized();
  }

  const now = new Date();
  if (key.revokedAt) {
    throw unauthorized();
  }
  if (key.expiresAt && key.expiresAt.getTime() <= now.getTime()) {
    throw unauthorized();
  }
  if (key.replacedByKeyId && key.rotationOverlapEndsAt) {
    if (key.rotationOverlapEndsAt.getTime() <= now.getTime()) {
      throw unauthorized();
    }
  }

  const permissions = key.permissions ?? [];
  if (!permissions.includes("reports:write")) {
    throw unauthorized();
  }

  return {
    id: key.id,
    keyId: key.keyId,
    organizationId: key.organizationId,
    automationId: key.automationId,
    environmentId: key.environmentId,
    automationEnvironmentId: key.automationEnvironmentId,
    permissions,
    lastUsedAt: key.lastUsedAt,
  };
}

async function findExistingDuplicate(
  tx: Db,
  organizationId: string,
  automationEnvironmentId: string,
  input: CreateReportInput,
) {
  if (input.idempotencyKey) {
    const byIdempotency = await tx.query.runs.findFirst({
      where: and(
        eq(runs.organizationId, organizationId),
        eq(runs.automationEnvironmentId, automationEnvironmentId),
        eq(runs.idempotencyKey, input.idempotencyKey),
      ),
    });
    if (byIdempotency) {
      return byIdempotency;
    }
  }
  if (input.externalRunId) {
    return tx.query.runs.findFirst({
      where: and(
        eq(runs.organizationId, organizationId),
        eq(runs.automationEnvironmentId, automationEnvironmentId),
        eq(runs.externalRunId, input.externalRunId),
      ),
    });
  }
  return undefined;
}

export async function ingestReport(
  db: Db,
  apiKey: AuthenticatedApiKey,
  input: CreateReportInput,
  limits: ReportLimits,
  options: { now?: Date } = {},
): Promise<IngestReportResult> {
  try {
    assertJsonDepth(input.payload ?? {}, limits.maxJsonDepth);
    assertJsonDepth(input.metadata ?? {}, limits.maxJsonDepth);
  } catch (error) {
    throw unprocessable(error instanceof Error ? error.message : "Invalid JSON depth");
  }

  if ((input.errors?.length ?? 0) > limits.maxErrors) {
    throw unprocessable(`Too many errors (max ${limits.maxErrors})`);
  }
  if ((input.warnings?.length ?? 0) > limits.maxWarnings) {
    throw unprocessable(`Too many warnings (max ${limits.maxWarnings})`);
  }
  if ((input.artifacts?.length ?? 0) > limits.maxArtifacts) {
    throw unprocessable(`Too many artifacts (max ${limits.maxArtifacts})`);
  }

  const metrics = normalizeMetrics(input.metrics, limits.maxMetrics);

  try {
    return await db.transaction(async (tx) => {
      const [autoEnv] = await tx
        .select()
        .from(automationEnvironments)
        .where(
          and(
            eq(automationEnvironments.id, apiKey.automationEnvironmentId),
            eq(automationEnvironments.organizationId, apiKey.organizationId),
          ),
        )
        .for("update");

      if (!autoEnv) {
        throw unauthorized();
      }

      const existing = await findExistingDuplicate(
        tx as unknown as Db,
        apiKey.organizationId,
        apiKey.automationEnvironmentId,
        input,
      );
      if (existing) {
        const automation = await tx.query.automations.findFirst({
          where: eq(automations.id, apiKey.automationId),
        });
        const environment = await tx.query.environments.findFirst({
          where: eq(environments.id, apiKey.environmentId),
        });
        return {
          runId: existing.id,
          duplicate: true,
          status: existing.status,
          receivedAt: existing.receivedAt.toISOString(),
          automation: automation?.slug,
          environment: environment?.slug,
          health: autoEnv.currentHealth,
          nextExpectedAt: autoEnv.nextExpectedAt?.toISOString() ?? null,
          missingAt: autoEnv.missingAt?.toISOString() ?? null,
        };
      }

      const receivedAt = options.now ?? new Date();
      const clientStartedAt = input.startedAt ? new Date(input.startedAt) : null;
      const clientFinishedAt = input.finishedAt ? new Date(input.finishedAt) : null;
      const effectiveReportAt = clientFinishedAt ?? receivedAt;
      const isEffective =
        autoEnv.lastReportAt === null ||
        effectiveReportAt.getTime() >= autoEnv.lastReportAt.getTime();

      const [run] = await tx
        .insert(runs)
        .values({
          organizationId: apiKey.organizationId,
          automationId: apiKey.automationId,
          environmentId: apiKey.environmentId,
          automationEnvironmentId: apiKey.automationEnvironmentId,
          apiKeyId: apiKey.id,
          externalRunId: input.externalRunId ?? null,
          idempotencyKey: input.idempotencyKey ?? null,
          status: input.status,
          severity: input.severity ?? null,
          message: input.message,
          summary: input.summary ?? null,
          receivedAt,
          effectiveReportAt,
          schemaVersion: input.schemaVersion ?? 1,
          payload: input.payload ?? {},
          metadata: input.metadata ?? {},
          source: (input.source as Record<string, unknown> | null | undefined) ?? null,
          git: (input.git as Record<string, unknown> | null | undefined) ?? null,
          payloadTruncated: false,
          clientStartedAt,
          clientFinishedAt,
          durationMs: input.durationMs ?? null,
        })
        .returning();

      if (!run) {
        throw unprocessable("Failed to store run");
      }

      if (metrics.length > 0) {
        await tx.insert(runMetrics).values(
          metrics.map((metric) => ({
            organizationId: apiKey.organizationId,
            runId: run.id,
            name: metric.name,
            numericValue: metric.numericValue,
            textValue: metric.textValue,
            unit: metric.unit,
          })),
        );
      }

      if (input.errors && input.errors.length > 0) {
        await tx.insert(runErrors).values(
          input.errors.map((error) => ({
            organizationId: apiKey.organizationId,
            runId: run.id,
            code: error.code ?? null,
            message: error.message,
            errorCount: error.count ?? null,
            stackTrace: error.stackTrace ?? null,
            details: error.details ?? {},
          })),
        );
      }

      if (input.warnings && input.warnings.length > 0) {
        await tx.insert(runWarnings).values(
          input.warnings.map((warning) => ({
            organizationId: apiKey.organizationId,
            runId: run.id,
            code: warning.code ?? null,
            message: warning.message,
            warningCount: warning.count ?? null,
            details: warning.details ?? {},
          })),
        );
      }

      if (input.artifacts && input.artifacts.length > 0) {
        await tx.insert(runArtifacts).values(
          input.artifacts.map((artifact) => ({
            organizationId: apiKey.organizationId,
            runId: run.id,
            name: artifact.name,
            type: artifact.type,
            url: artifact.url,
            metadata: artifact.metadata ?? {},
          })),
        );
      }

      // Historical reports are stored but must not mutate health or resolve incidents.
      if (!isEffective) {
        await tx.insert(outboxEvents).values({
          organizationId: apiKey.organizationId,
          eventType: "run.received",
          aggregateType: "run",
          aggregateId: run.id,
          payload: {
            runId: run.id,
            status: run.status,
            historical: true,
            automationId: apiKey.automationId,
            environmentId: apiKey.environmentId,
          },
          idempotencyKey: outboxIdempotencyKey(run.id, "run.received"),
        });
        const automation = await tx.query.automations.findFirst({
          where: eq(automations.id, apiKey.automationId),
        });
        const environment = await tx.query.environments.findFirst({
          where: eq(environments.id, apiKey.environmentId),
        });
        return {
          runId: run.id,
          duplicate: false,
          status: run.status,
          receivedAt: receivedAt.toISOString(),
          automation: automation?.slug,
          environment: environment?.slug,
          health: autoEnv.currentHealth,
          nextExpectedAt: autoEnv.nextExpectedAt?.toISOString() ?? null,
          missingAt: autoEnv.missingAt?.toISOString() ?? null,
        };
      }

      const previousHealth = autoEnv.currentHealth;
      const isFirstReport = autoEnv.firstReportAt === null;
      const monitoringActive = autoEnv.monitoringEnabled && previousHealth !== "maintenance";
      let nextHealth = previousHealth;
      let nextExpectedAt = autoEnv.nextExpectedAt;
      let missingAt = autoEnv.missingAt;
      let healthChangedAt = autoEnv.currentHealthChangedAt;

      if (!autoEnv.monitoringEnabled) {
        nextHealth = "disabled";
      } else if (previousHealth === "maintenance") {
        nextHealth = "maintenance";
      } else {
        nextHealth = mapStatusToHealth(input.status);
        const deadlines = calculateDeadlines(
          effectiveReportAt,
          autoEnv.intervalSeconds,
          autoEnv.gracePeriodSeconds,
        );
        nextExpectedAt = deadlines.nextExpectedAt;
        missingAt = deadlines.missingAt;
      }

      if (nextHealth !== previousHealth) {
        healthChangedAt = receivedAt;
      }

      await tx
        .update(automationEnvironments)
        .set({
          firstReportAt: autoEnv.firstReportAt ?? receivedAt,
          lastReportAt: receivedAt,
          lastSuccessAt: input.status === "success" ? receivedAt : autoEnv.lastSuccessAt,
          lastWarningAt: input.status === "warning" ? receivedAt : autoEnv.lastWarningAt,
          lastFailureAt: input.status === "failure" ? receivedAt : autoEnv.lastFailureAt,
          lastEffectiveRunId: run.id,
          currentHealth: nextHealth,
          currentHealthChangedAt: healthChangedAt,
          nextExpectedAt: monitoringActive ? nextExpectedAt : null,
          missingAt: monitoringActive ? missingAt : null,
          updatedAt: receivedAt,
          version: sql`${automationEnvironments.version} + 1`,
        })
        .where(eq(automationEnvironments.id, autoEnv.id));

      // Missing recovery / resume — only for newly accepted effective reports.
      if (previousHealth === "missing" && monitoringActive) {
        if (input.status === "success") {
          await resolveActiveIncident(tx, {
            organizationId: apiKey.organizationId,
            automationEnvironmentId: autoEnv.id,
            incidentType: "missing",
            resolutionRunId: run.id,
            eventType: "reporting.recovered",
            eventPayload: { runId: run.id, status: input.status },
            now: receivedAt,
          });
        } else if (input.status === "warning") {
          await resolveActiveIncident(tx, {
            organizationId: apiKey.organizationId,
            automationEnvironmentId: autoEnv.id,
            incidentType: "missing",
            resolutionRunId: run.id,
            eventType: "reporting.resumed",
            eventPayload: { runId: run.id, status: input.status },
            now: receivedAt,
          });
        } else if (input.status === "failure") {
          await resolveActiveIncident(tx, {
            organizationId: apiKey.organizationId,
            automationEnvironmentId: autoEnv.id,
            incidentType: "missing",
            resolutionRunId: run.id,
            eventType: "reporting.resumed_but_failed",
            eventPayload: { runId: run.id, status: input.status },
            now: receivedAt,
          });
        }
      }

      // Failure incident policy: open/reuse on failure; resolve on success/warning.
      // Warning incidents are intentionally not opened (MVP alert-via-outbox policy).
      if (monitoringActive) {
        if (input.status === "failure") {
          await openOrReuseIncident(tx, {
            organizationId: apiKey.organizationId,
            automationEnvironmentId: autoEnv.id,
            incidentType: "failure",
            severity: input.severity ?? "high",
            title: "Automation reported failure",
            summary: input.message,
            openingRunId: run.id,
            eventType: "health.failing",
            eventPayload: { runId: run.id, message: input.message },
            now: receivedAt,
          });
        } else if (input.status === "success" || input.status === "warning") {
          await resolveActiveIncident(tx, {
            organizationId: apiKey.organizationId,
            automationEnvironmentId: autoEnv.id,
            incidentType: "failure",
            resolutionRunId: run.id,
            eventType: input.status === "success" ? "reporting.recovered" : "incident.resolved",
            eventPayload: { runId: run.id, status: input.status, via: "failure_cleared" },
            now: receivedAt,
          });
        }
      }

      const outboxRows: {
        organizationId: string;
        eventType: string;
        aggregateType: string;
        aggregateId: string;
        payload: Record<string, unknown>;
        idempotencyKey: string;
      }[] = [
        {
          organizationId: apiKey.organizationId,
          eventType: "run.received",
          aggregateType: "run",
          aggregateId: run.id,
          payload: {
            runId: run.id,
            status: run.status,
            automationId: apiKey.automationId,
            environmentId: apiKey.environmentId,
          },
          idempotencyKey: outboxIdempotencyKey(run.id, "run.received"),
        },
      ];

      if (input.status === "warning") {
        outboxRows.push({
          organizationId: apiKey.organizationId,
          eventType: "run.warning",
          aggregateType: "run",
          aggregateId: run.id,
          payload: { runId: run.id, message: run.message },
          idempotencyKey: outboxIdempotencyKey(run.id, "run.warning"),
        });
      }
      if (input.status === "failure") {
        outboxRows.push({
          organizationId: apiKey.organizationId,
          eventType: "run.failure",
          aggregateType: "run",
          aggregateId: run.id,
          payload: { runId: run.id, message: run.message },
          idempotencyKey: outboxIdempotencyKey(run.id, "run.failure"),
        });
      }
      if (isFirstReport) {
        outboxRows.push({
          organizationId: apiKey.organizationId,
          eventType: "automation.first_report_received",
          aggregateType: "automation",
          aggregateId: apiKey.automationId,
          payload: { runId: run.id, automationId: apiKey.automationId },
          idempotencyKey: outboxIdempotencyKey(run.id, "automation.first_report_received"),
        });
      }
      if (nextHealth !== previousHealth) {
        outboxRows.push({
          organizationId: apiKey.organizationId,
          eventType: "automation.health_changed",
          aggregateType: "automation_environment",
          aggregateId: autoEnv.id,
          payload: {
            from: previousHealth,
            to: nextHealth,
            runId: run.id,
          },
          idempotencyKey: outboxIdempotencyKey(run.id, "automation.health_changed"),
        });
      }

      await tx.insert(outboxEvents).values(outboxRows);
      const automation = await tx.query.automations.findFirst({
        where: eq(automations.id, apiKey.automationId),
      });
      const environment = await tx.query.environments.findFirst({
        where: eq(environments.id, apiKey.environmentId),
      });

      return {
        runId: run.id,
        duplicate: false,
        status: run.status,
        receivedAt: receivedAt.toISOString(),
        automation: automation?.slug,
        environment: environment?.slug,
        health: nextHealth,
        nextExpectedAt: monitoringActive ? (nextExpectedAt?.toISOString() ?? null) : null,
        missingAt: monitoringActive ? (missingAt?.toISOString() ?? null) : null,
      };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      const existing = await findExistingDuplicate(
        db,
        apiKey.organizationId,
        apiKey.automationEnvironmentId,
        input,
      );
      if (existing) {
        return { runId: existing.id, duplicate: true };
      }
    }
    throw error;
  }
}

/** Best-effort last_used_at update outside the locked ingest transaction. */
export async function touchApiKeyLastUsed(db: Db, apiKey: AuthenticatedApiKey): Promise<void> {
  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  if (apiKey.lastUsedAt && apiKey.lastUsedAt.getTime() > fiveMinutesAgo) {
    return;
  }
  await db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, apiKey.id));
}

export async function getRunDetails(db: Db, organizationId: string, runId: string) {
  const run = await db.query.runs.findFirst({
    where: and(eq(runs.id, runId), eq(runs.organizationId, organizationId)),
    with: {
      metrics: true,
      errors: true,
      warnings: true,
      artifacts: true,
      automation: true,
      environment: true,
    },
  });
  return run ?? null;
}
