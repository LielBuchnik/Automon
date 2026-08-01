import { and, eq, sql } from "drizzle-orm";
import {
  automationEnvironments,
  maintenanceWindows,
  outboxEvents,
  type Database,
} from "@automon/database";
import { openOrReuseIncident, resolveActiveIncident } from "../incidents/service.js";
import { decideHealthTransition } from "./transitions.js";

type Db = Database["db"];

export type EvaluatorStats = {
  scanned: number;
  claimed: number;
  delayed: number;
  missing: number;
  incidentsOpened: number;
  duplicateConflicts: number;
  outboxWritten: number;
  disabledResolved: number;
  durationMs: number;
};

function rowsOf<T extends Record<string, unknown>>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  const withRows = result as { rows?: T[] };
  return withRows.rows ?? [];
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

async function insertOutboxIgnoreDuplicate(
  tx: Parameters<Parameters<Db["transaction"]>[0]>[0],
  values: typeof outboxEvents.$inferInsert,
): Promise<boolean> {
  try {
    await tx.insert(outboxEvents).values(values);
    return true;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return false;
    }
    throw error;
  }
}

async function isInMaintenance(
  tx: Parameters<Parameters<Db["transaction"]>[0]>[0],
  automationEnvironmentId: string,
  now: Date,
) {
  const nowIso = now.toISOString();
  const window = await tx.query.maintenanceWindows.findFirst({
    where: and(
      eq(maintenanceWindows.automationEnvironmentId, automationEnvironmentId),
      sql`${maintenanceWindows.startsAt} <= ${nowIso}::timestamptz`,
      sql`${maintenanceWindows.endsAt} > ${nowIso}::timestamptz`,
    ),
  });
  return Boolean(window);
}

export async function evaluateMonitoringBatch(
  db: Db,
  options: { now?: Date; batchSize?: number } = {},
): Promise<EvaluatorStats> {
  const now = options.now ?? new Date();
  const nowIso = now.toISOString();
  const batchSize = Math.min(Math.max(options.batchSize ?? 100, 1), 500);
  const started = Date.now();
  const stats: EvaluatorStats = {
    scanned: 0,
    claimed: 0,
    delayed: 0,
    missing: 0,
    incidentsOpened: 0,
    duplicateConflicts: 0,
    outboxWritten: 0,
    disabledResolved: 0,
    durationMs: 0,
  };

  const disabledResult = await db.execute(sql`
    select i.organization_id, i.automation_environment_id
    from incidents i
    inner join automation_environments ae on ae.id = i.automation_environment_id
    where i.incident_type = 'missing'
      and i.status in ('open', 'acknowledged', 'investigating', 'monitoring')
      and ae.monitoring_enabled = false
    limit ${batchSize}
  `);

  for (const row of rowsOf<{ organization_id: string; automation_environment_id: string }>(
    disabledResult,
  )) {
    await db.transaction(async (tx) => {
      await resolveActiveIncident(tx, {
        organizationId: String(row.organization_id),
        automationEnvironmentId: String(row.automation_environment_id),
        incidentType: "missing",
        eventType: "incident.resolved",
        eventPayload: { reason: "monitoring_disabled" },
        now,
      });
      await tx
        .update(automationEnvironments)
        .set({
          currentHealth: "disabled",
          currentHealthChangedAt: now,
          nextExpectedAt: null,
          missingAt: null,
          updatedAt: now,
          version: sql`${automationEnvironments.version} + 1`,
        })
        .where(eq(automationEnvironments.id, String(row.automation_environment_id)));
    });
    stats.disabledResolved += 1;
    stats.outboxWritten += 1;
  }

  await db.transaction(async (tx) => {
    const claimed = await tx.execute(sql`
      select id
      from automation_environments
      where monitoring_enabled = true
        and current_health <> 'disabled'
        and (
          current_health = 'maintenance'
          or (missing_at is not null and missing_at <= ${nowIso}::timestamptz
            and current_health in ('healthy', 'warning', 'failing', 'delayed', 'unknown'))
          or (next_expected_at is not null and next_expected_at <= ${nowIso}::timestamptz
            and current_health in ('healthy', 'warning', 'failing', 'unknown'))
          or (first_report_at is null and monitoring_starts_at is not null
            and monitoring_starts_at <= ${nowIso}::timestamptz
            and current_health = 'unknown')
        )
      order by missing_at asc nulls last, next_expected_at asc nulls last
      limit ${batchSize}
      for update skip locked
    `);

    const claimedIds = rowsOf<{ id: string }>(claimed).map((row) => String(row.id));
    stats.scanned = claimedIds.length;
    stats.claimed = claimedIds.length;

    for (const id of claimedIds) {
      const [row] = await tx
        .select()
        .from(automationEnvironments)
        .where(eq(automationEnvironments.id, id));
      if (!row) continue;

      const inMaintenance = await isInMaintenance(tx, row.id, now);
      if (inMaintenance) {
        if (row.currentHealth !== "maintenance") {
          await tx
            .update(automationEnvironments)
            .set({
              currentHealth: "maintenance",
              currentHealthChangedAt: now,
              updatedAt: now,
              version: sql`${automationEnvironments.version} + 1`,
            })
            .where(eq(automationEnvironments.id, row.id));
        }
        continue;
      }

      let currentHealth = row.currentHealth;
      if (row.currentHealth === "maintenance") {
        currentHealth = row.lastFailureAt
          ? "failing"
          : row.lastWarningAt
            ? "warning"
            : row.lastSuccessAt
              ? "healthy"
              : "unknown";
      }

      let decision = decideHealthTransition({
        now,
        monitoringEnabled: row.monitoringEnabled,
        currentHealth,
        nextExpectedAt: row.nextExpectedAt,
        missingAt: row.missingAt,
        firstReportAt: row.firstReportAt,
        monitoringStartsAt: row.monitoringStartsAt,
        inMaintenance: false,
        gracePeriodSeconds: row.gracePeriodSeconds,
      });

      if (decision.action === "seed_deadlines") {
        await tx
          .update(automationEnvironments)
          .set({
            nextExpectedAt: decision.nextExpectedAt,
            missingAt: decision.missingAt,
            currentHealth,
            updatedAt: now,
            version: sql`${automationEnvironments.version} + 1`,
          })
          .where(eq(automationEnvironments.id, row.id));

        decision = decideHealthTransition({
          now,
          monitoringEnabled: row.monitoringEnabled,
          currentHealth,
          nextExpectedAt: decision.nextExpectedAt,
          missingAt: decision.missingAt,
          firstReportAt: row.firstReportAt,
          monitoringStartsAt: row.monitoringStartsAt,
          inMaintenance: false,
          gracePeriodSeconds: row.gracePeriodSeconds,
        });
      }

      if (decision.action === "delayed") {
        await tx
          .update(automationEnvironments)
          .set({
            currentHealth: "delayed",
            currentHealthChangedAt: now,
            updatedAt: now,
            version: sql`${automationEnvironments.version} + 1`,
          })
          .where(eq(automationEnvironments.id, row.id));

        const written = await insertOutboxIgnoreDuplicate(tx, {
          organizationId: row.organizationId,
          eventType: "health.delayed",
          aggregateType: "automation_environment",
          aggregateId: row.id,
          payload: {
            from: currentHealth,
            to: "delayed",
            nextExpectedAt: row.nextExpectedAt?.toISOString() ?? null,
          },
          idempotencyKey: `ae:${row.id}:health.delayed:${row.nextExpectedAt?.toISOString() ?? "none"}`,
          createdAt: now,
        });
        stats.delayed += 1;
        if (written) stats.outboxWritten += 1;
        continue;
      }

      if (decision.action === "missing") {
        await tx
          .update(automationEnvironments)
          .set({
            currentHealth: "missing",
            currentHealthChangedAt: now,
            updatedAt: now,
            version: sql`${automationEnvironments.version} + 1`,
          })
          .where(eq(automationEnvironments.id, row.id));

        const opened = await openOrReuseIncident(tx, {
          organizationId: row.organizationId,
          automationEnvironmentId: row.id,
          incidentType: "missing",
          severity: "high",
          title: "Automation report missing",
          summary: `Expected report missing after ${row.missingAt?.toISOString() ?? "deadline"}`,
          eventType: "health.missing",
          eventPayload: {
            missingAt: row.missingAt?.toISOString() ?? null,
            nextExpectedAt: row.nextExpectedAt?.toISOString() ?? null,
            previousHealth: currentHealth,
          },
          now,
        });

        if (opened.created) {
          stats.incidentsOpened += 1;
        } else {
          stats.duplicateConflicts += 1;
        }

        const written = await insertOutboxIgnoreDuplicate(tx, {
          organizationId: row.organizationId,
          eventType: "health.missing",
          aggregateType: "automation_environment",
          aggregateId: row.id,
          payload: {
            from: currentHealth,
            to: "missing",
            incidentId: opened.incident.id,
            missingAt: row.missingAt?.toISOString() ?? null,
          },
          idempotencyKey: `ae:${row.id}:health.missing:${row.missingAt?.toISOString() ?? "none"}`,
          createdAt: now,
        });

        stats.missing += 1;
        stats.outboxWritten += (opened.created ? 1 : 0) + (written ? 1 : 0);
      }
    }
  });

  stats.durationMs = Date.now() - started;
  return stats;
}
