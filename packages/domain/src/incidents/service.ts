import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { canEditContent, canViewOrganization } from "@automon/auth";
import {
  auditLogs,
  incidentEvents,
  incidents,
  outboxEvents,
  type Database,
  type IncidentStatus,
  type IncidentType,
} from "@automon/database";
import type { Actor } from "../automations/service.js";
import { forbidden, notFound } from "../errors.js";

type Db = Database["db"];
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const ACTIVE_STATUSES: IncidentStatus[] = ["open", "acknowledged", "investigating", "monitoring"];

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: string }).code === "23505"
  );
}

export async function findActiveIncident(
  db: Db | Tx,
  organizationId: string,
  automationEnvironmentId: string,
  incidentType: IncidentType,
) {
  return db.query.incidents.findFirst({
    where: and(
      eq(incidents.organizationId, organizationId),
      eq(incidents.automationEnvironmentId, automationEnvironmentId),
      eq(incidents.incidentType, incidentType),
      inArray(incidents.status, ACTIVE_STATUSES),
    ),
  });
}

export async function openOrReuseIncident(
  tx: Tx,
  args: {
    organizationId: string;
    automationEnvironmentId: string;
    incidentType: IncidentType;
    severity?: "low" | "medium" | "high" | "critical";
    title: string;
    summary?: string | null;
    openingRunId?: string | null;
    eventType: string;
    eventPayload?: Record<string, unknown>;
    now: Date;
  },
) {
  const existing = await findActiveIncident(
    tx,
    args.organizationId,
    args.automationEnvironmentId,
    args.incidentType,
  );
  if (existing) {
    await tx.insert(incidentEvents).values({
      organizationId: args.organizationId,
      incidentId: existing.id,
      eventType: args.eventType,
      runId: args.openingRunId ?? null,
      payload: args.eventPayload ?? {},
      createdAt: args.now,
    });
    await tx
      .update(incidents)
      .set({ lastEventAt: args.now, updatedAt: args.now })
      .where(eq(incidents.id, existing.id));
    return { incident: existing, created: false };
  }

  try {
    const [created] = await tx
      .insert(incidents)
      .values({
        organizationId: args.organizationId,
        automationEnvironmentId: args.automationEnvironmentId,
        incidentType: args.incidentType,
        status: "open",
        severity: args.severity ?? (args.incidentType === "missing" ? "high" : "medium"),
        title: args.title,
        summary: args.summary ?? null,
        openedAt: args.now,
        openingRunId: args.openingRunId ?? null,
        lastEventAt: args.now,
        createdAt: args.now,
        updatedAt: args.now,
      })
      .returning();

    if (!created) {
      throw notFound("Failed to open incident");
    }

    await tx.insert(incidentEvents).values({
      organizationId: args.organizationId,
      incidentId: created.id,
      eventType: "incident.opened",
      runId: args.openingRunId ?? null,
      payload: args.eventPayload ?? { title: args.title },
      createdAt: args.now,
    });

    if (args.eventType !== "incident.opened") {
      await tx.insert(incidentEvents).values({
        organizationId: args.organizationId,
        incidentId: created.id,
        eventType: args.eventType,
        runId: args.openingRunId ?? null,
        payload: args.eventPayload ?? {},
        createdAt: args.now,
      });
    }

    await tx.insert(outboxEvents).values({
      organizationId: args.organizationId,
      eventType: "incident.opened",
      aggregateType: "incident",
      aggregateId: created.id,
      payload: {
        incidentId: created.id,
        incidentType: args.incidentType,
        automationEnvironmentId: args.automationEnvironmentId,
      },
      idempotencyKey: `incident:${created.id}:incident.opened`,
      createdAt: args.now,
    });

    return { incident: created, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
    const raced = await findActiveIncident(
      tx,
      args.organizationId,
      args.automationEnvironmentId,
      args.incidentType,
    );
    if (!raced) {
      throw error;
    }
    await tx.insert(incidentEvents).values({
      organizationId: args.organizationId,
      incidentId: raced.id,
      eventType: args.eventType,
      runId: args.openingRunId ?? null,
      payload: { ...(args.eventPayload ?? {}), duplicateOpenConflict: true },
      createdAt: args.now,
    });
    return { incident: raced, created: false };
  }
}

export async function resolveActiveIncident(
  tx: Tx,
  args: {
    organizationId: string;
    automationEnvironmentId: string;
    incidentType: IncidentType;
    resolutionRunId?: string | null;
    eventType: string;
    eventPayload?: Record<string, unknown>;
    now: Date;
  },
) {
  const existing = await findActiveIncident(
    tx,
    args.organizationId,
    args.automationEnvironmentId,
    args.incidentType,
  );
  if (!existing) {
    return null;
  }

  const [resolved] = await tx
    .update(incidents)
    .set({
      status: "resolved",
      resolvedAt: args.now,
      resolutionRunId: args.resolutionRunId ?? null,
      lastEventAt: args.now,
      updatedAt: args.now,
    })
    .where(eq(incidents.id, existing.id))
    .returning();

  await tx.insert(incidentEvents).values({
    organizationId: args.organizationId,
    incidentId: existing.id,
    eventType: args.eventType,
    runId: args.resolutionRunId ?? null,
    payload: args.eventPayload ?? {},
    createdAt: args.now,
  });

  if (args.eventType !== "incident.resolved") {
    await tx.insert(incidentEvents).values({
      organizationId: args.organizationId,
      incidentId: existing.id,
      eventType: "incident.resolved",
      runId: args.resolutionRunId ?? null,
      payload: { via: args.eventType },
      createdAt: args.now,
    });
  }

  await tx.insert(outboxEvents).values({
    organizationId: args.organizationId,
    eventType: args.eventType,
    aggregateType: "incident",
    aggregateId: existing.id,
    payload: {
      incidentId: existing.id,
      incidentType: args.incidentType,
      runId: args.resolutionRunId ?? null,
      ...(args.eventPayload ?? {}),
    },
    idempotencyKey: `incident:${existing.id}:${args.eventType}:${args.resolutionRunId ?? "none"}`,
    createdAt: args.now,
  });

  return resolved ?? existing;
}

export async function acknowledgeIncident(
  db: Db,
  actor: Actor,
  incidentId: string,
  now = new Date(),
) {
  if (!canEditContent(actor.role)) {
    throw forbidden("Viewer cannot acknowledge incidents");
  }

  const incident = await db.query.incidents.findFirst({
    where: and(eq(incidents.id, incidentId), eq(incidents.organizationId, actor.organizationId)),
  });
  if (!incident) {
    throw notFound("Incident not found");
  }
  if (!ACTIVE_STATUSES.includes(incident.status)) {
    throw forbidden("Incident is not active");
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(incidents)
      .set({
        status: "acknowledged",
        acknowledgedAt: now,
        acknowledgedBy: actor.userId,
        lastEventAt: now,
        updatedAt: now,
      })
      .where(eq(incidents.id, incident.id))
      .returning();

    await tx.insert(incidentEvents).values({
      organizationId: actor.organizationId,
      incidentId: incident.id,
      eventType: "incident.acknowledged",
      payload: { acknowledgedBy: actor.userId },
      createdAt: now,
    });

    await tx.insert(auditLogs).values({
      organizationId: actor.organizationId,
      actorUserId: actor.userId,
      action: "incident.acknowledged",
      resourceType: "incident",
      resourceId: incident.id,
      metadata: { previousStatus: incident.status },
      createdAt: now,
    });

    return updated!;
  });
}

export async function listActiveIncidents(db: Db, actor: Actor) {
  if (!canViewOrganization(actor.role)) {
    throw forbidden();
  }
  return db.query.incidents.findMany({
    where: and(
      eq(incidents.organizationId, actor.organizationId),
      inArray(incidents.status, ACTIVE_STATUSES),
    ),
    orderBy: [desc(incidents.openedAt)],
    with: {
      automationEnvironment: {
        with: { automation: true, environment: true },
      },
      events: {
        orderBy: [desc(incidentEvents.createdAt)],
        limit: 20,
      },
    },
  });
}

export async function getIncidentDetails(db: Db, actor: Actor, incidentId: string) {
  if (!canViewOrganization(actor.role)) {
    throw forbidden();
  }
  const incident = await db.query.incidents.findFirst({
    where: and(eq(incidents.id, incidentId), eq(incidents.organizationId, actor.organizationId)),
    with: {
      automationEnvironment: {
        with: { automation: true, environment: true },
      },
      events: {
        orderBy: [desc(incidentEvents.createdAt)],
      },
    },
  });
  if (!incident) {
    throw notFound("Incident not found");
  }
  return incident;
}

export async function listMissingAutomations(db: Db, actor: Actor) {
  if (!canViewOrganization(actor.role)) {
    throw forbidden();
  }
  return db.execute(sql`
    select
      ae.id as automation_environment_id,
      a.name as automation_name,
      a.slug as automation_slug,
      e.name as environment_name,
      ae.current_health,
      ae.last_report_at,
      ae.next_expected_at,
      ae.missing_at,
      ae.first_report_at,
      u.name as owner_name,
      i.id as incident_id,
      i.status as incident_status,
      i.opened_at as incident_opened_at
    from automation_environments ae
    inner join automations a on a.id = ae.automation_id
    inner join environments e on e.id = ae.environment_id
    inner join "user" u on u.id = a.primary_owner_id
    left join incidents i
      on i.automation_environment_id = ae.id
     and i.organization_id = ae.organization_id
     and i.incident_type = 'missing'
     and i.status in ('open', 'acknowledged', 'investigating', 'monitoring')
    where ae.organization_id = ${actor.organizationId}
      and ae.current_health = 'missing'
      and a.deleted_at is null
    order by ae.missing_at asc nulls last
  `);
}

export { ACTIVE_STATUSES };
