import { and, count, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import { canViewOrganization } from "@automon/auth";
import {
  automationEnvironments,
  automationTags,
  automations,
  environments,
  incidentEvents,
  incidents,
  runs,
  user,
  type Database,
} from "@automon/database";
import type { Actor } from "../automations/service.js";
import { forbidden } from "../errors.js";
import type { DashboardSummary } from "./dashboard-types.js";
import { overdueSeconds } from "./stats.js";

export type { DashboardSummary } from "./dashboard-types.js";

type Db = Database["db"];

function assertCanView(actor: Actor) {
  if (!canViewOrganization(actor.role)) throw forbidden();
}

export async function getDashboardSummary(
  db: Db,
  actor: Actor,
  now = new Date(),
): Promise<DashboardSummary> {
  assertCanView(actor);
  const orgId = actor.organizationId;
  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const healthRows = await db
    .select({
      health: automationEnvironments.currentHealth,
      value: count(),
    })
    .from(automationEnvironments)
    .innerJoin(automations, eq(automations.id, automationEnvironments.automationId))
    .where(and(eq(automationEnvironments.organizationId, orgId), isNull(automations.deletedAt)))
    .groupBy(automationEnvironments.currentHealth);

  const counts = {
    total: 0,
    healthy: 0,
    warning: 0,
    failing: 0,
    delayed: 0,
    missing: 0,
    disabled: 0,
    maintenance: 0,
    unknown: 0,
  };
  for (const row of healthRows) {
    const key = row.health as keyof typeof counts;
    if (key in counts && key !== "total") {
      counts[key] = Number(row.value);
    }
    counts.total += Number(row.value);
  }

  const [reportsRow] = await db
    .select({ value: count() })
    .from(runs)
    .where(and(eq(runs.organizationId, orgId), gte(runs.receivedAt, since24h)));

  const [incidentsRow] = await db
    .select({ value: count() })
    .from(incidents)
    .where(and(eq(incidents.organizationId, orgId), gte(incidents.openedAt, since24h)));

  const [recoveriesRow] = await db
    .select({ value: count() })
    .from(incidentEvents)
    .where(
      and(
        eq(incidentEvents.organizationId, orgId),
        gte(incidentEvents.createdAt, since24h),
        inArray(incidentEvents.eventType, [
          "reporting.recovered",
          "reporting.resumed",
          "reporting.resumed_but_failed",
        ]),
      ),
    );

  const attentionHealth = ["missing", "failing", "delayed", "warning"] as const;
  const attentionRows = await db
    .select({
      automationEnvironment: automationEnvironments,
      automation: automations,
      environment: environments,
      owner: user,
    })
    .from(automationEnvironments)
    .innerJoin(automations, eq(automations.id, automationEnvironments.automationId))
    .innerJoin(environments, eq(environments.id, automationEnvironments.environmentId))
    .innerJoin(user, eq(user.id, automations.primaryOwnerId))
    .where(
      and(
        eq(automationEnvironments.organizationId, orgId),
        isNull(automations.deletedAt),
        inArray(automationEnvironments.currentHealth, [...attentionHealth]),
      ),
    )
    .orderBy(
      sql`case ${automationEnvironments.currentHealth}
        when 'missing' then 0
        when 'failing' then 1
        when 'delayed' then 2
        else 3 end`,
      desc(automationEnvironments.lastReportAt),
    )
    .limit(25);

  const aeIds = attentionRows.map((r) => r.automationEnvironment.id);
  const autoIds = attentionRows.map((r) => r.automation.id);

  const activeIncidentRows =
    aeIds.length === 0
      ? []
      : await db.query.incidents.findMany({
          where: and(
            eq(incidents.organizationId, orgId),
            inArray(incidents.automationEnvironmentId, aeIds),
            inArray(incidents.status, ["open", "acknowledged", "investigating", "monitoring"]),
          ),
        });
  const incidentByAe = new Map(activeIncidentRows.map((i) => [i.automationEnvironmentId, i]));

  const tagLinks =
    autoIds.length === 0
      ? []
      : await db.query.automationTags.findMany({
          where: and(
            eq(automationTags.organizationId, orgId),
            inArray(automationTags.automationId, autoIds),
          ),
          with: { tag: true },
        });
  const tagsByAuto = new Map<string, string[]>();
  for (const link of tagLinks) {
    const list = tagsByAuto.get(link.automationId) ?? [];
    list.push(link.tag.name);
    tagsByAuto.set(link.automationId, list);
  }

  const requiresAttention = attentionRows.map((row) => {
    const incident = incidentByAe.get(row.automationEnvironment.id) ?? null;
    return {
      automationEnvironmentId: row.automationEnvironment.id,
      name: row.automation.name,
      slug: row.automation.slug,
      environment: row.environment.name,
      health: row.automationEnvironment.currentHealth,
      lastReportAt: row.automationEnvironment.lastReportAt?.toISOString() ?? null,
      nextExpectedAt: row.automationEnvironment.nextExpectedAt?.toISOString() ?? null,
      overdueSeconds: overdueSeconds(
        now,
        row.automationEnvironment.currentHealth,
        row.automationEnvironment.nextExpectedAt,
        row.automationEnvironment.missingAt,
      ),
      ownerName: row.owner.name,
      tags: tagsByAuto.get(row.automation.id) ?? [],
      activeIncident: incident
        ? {
            id: incident.id,
            status: incident.status,
            incidentType: incident.incidentType,
          }
        : null,
    };
  });

  const activityEvents = await db
    .select({
      id: incidentEvents.id,
      eventType: incidentEvents.eventType,
      createdAt: incidentEvents.createdAt,
      incidentId: incidentEvents.incidentId,
    })
    .from(incidentEvents)
    .where(and(eq(incidentEvents.organizationId, orgId), gte(incidentEvents.createdAt, since7d)))
    .orderBy(desc(incidentEvents.createdAt))
    .limit(30);

  const recentRuns = await db
    .select({
      id: runs.id,
      status: runs.status,
      receivedAt: runs.receivedAt,
      slug: automations.slug,
      name: automations.name,
    })
    .from(runs)
    .innerJoin(automations, eq(automations.id, runs.automationId))
    .where(and(eq(runs.organizationId, orgId), gte(runs.receivedAt, since7d)))
    .orderBy(desc(runs.receivedAt))
    .limit(20);

  const recentActivity = [
    ...activityEvents.map((e) => ({
      id: e.id,
      eventType: e.eventType,
      createdAt: e.createdAt.toISOString(),
      title: e.eventType,
      automationSlug: null as string | null,
    })),
    ...recentRuns
      .filter((r) => r.status === "failure" || r.status === "warning")
      .map((r) => ({
        id: r.id,
        eventType: r.status === "failure" ? "run.failure" : "run.warning",
        createdAt: r.receivedAt.toISOString(),
        title: `${r.name} ${r.status}`,
        automationSlug: r.slug,
      })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30);

  const recoveryEvents = await db.execute(sql`
    select
      ie.id,
      ie.created_at,
      ie.run_id,
      a.name as automation_name,
      a.slug as automation_slug,
      e.name as environment_name,
      i.opened_at,
      i.resolved_at,
      ae.current_health
    from incident_events ie
    inner join incidents i on i.id = ie.incident_id
    inner join automation_environments ae on ae.id = i.automation_environment_id
    inner join automations a on a.id = ae.automation_id
    inner join environments e on e.id = ae.environment_id
    where ie.organization_id = ${orgId}
      and ie.event_type in ('reporting.recovered', 'reporting.resumed', 'reporting.resumed_but_failed')
      and ie.created_at >= ${since7d.toISOString()}::timestamptz
    order by ie.created_at desc
    limit 20
  `);
  const recoveryRows = Array.isArray(recoveryEvents)
    ? recoveryEvents
    : ((recoveryEvents as { rows?: Record<string, unknown>[] }).rows ?? []);

  const recentRecoveries = recoveryRows.map((row) => {
    const opened = row.opened_at ? new Date(String(row.opened_at)).getTime() : null;
    const resolved = row.resolved_at
      ? new Date(String(row.resolved_at)).getTime()
      : new Date(String(row.created_at)).getTime();
    return {
      id: String(row.id),
      automationName: String(row.automation_name),
      automationSlug: String(row.automation_slug),
      environmentName: String(row.environment_name),
      recoveredAt: new Date(String(row.created_at)).toISOString(),
      durationSeconds:
        opened && resolved ? Math.max(0, Math.floor((resolved - opened) / 1000)) : null,
      resolutionRunId: row.run_id ? String(row.run_id) : null,
      resultingHealth: row.current_health ? String(row.current_health) : null,
    };
  });

  const reportsByHourRaw = await db.execute(sql`
    select date_trunc('hour', received_at) as hour, count(*)::int as count
    from runs
    where organization_id = ${orgId}
      and received_at >= ${since7d.toISOString()}::timestamptz
    group by 1
    order by 1
  `);
  const resultDistRaw = await db.execute(sql`
    select status, count(*)::int as count
    from runs
    where organization_id = ${orgId}
      and received_at >= ${since7d.toISOString()}::timestamptz
    group by status
  `);
  const incidentsByDayRaw = await db.execute(sql`
    select date_trunc('day', opened_at) as day, count(*)::int as count
    from incidents
    where organization_id = ${orgId}
      and opened_at >= ${since7d.toISOString()}::timestamptz
    group by 1
    order by 1
  `);

  const asRows = (result: unknown) =>
    Array.isArray(result)
      ? (result as Record<string, unknown>[])
      : (((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<
          string,
          unknown
        >[]);

  return {
    counts,
    reportsLast24h: Number(reportsRow?.value ?? 0),
    incidentsOpenedLast24h: Number(incidentsRow?.value ?? 0),
    recoveriesLast24h: Number(recoveriesRow?.value ?? 0),
    requiresAttention,
    recentActivity,
    recentRecoveries,
    trends: {
      reportsByHour: asRows(reportsByHourRaw).map((r) => ({
        hour: new Date(String(r.hour)).toISOString(),
        count: Number(r.count),
      })),
      resultDistribution: asRows(resultDistRaw).map((r) => ({
        status: String(r.status),
        count: Number(r.count),
      })),
      incidentsByDay: asRows(incidentsByDayRaw).map((r) => ({
        day: new Date(String(r.day)).toISOString(),
        count: Number(r.count),
      })),
    },
  };
}
