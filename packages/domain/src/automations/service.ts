import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { canCreateAutomation, canEditAutomation, canViewAutomations } from "@automon/auth";
import {
  listAutomationsQuerySchema,
  type AutomationDetails,
  type AutomationListItem,
  type CreateAutomationInput,
  type ListAutomationsQuery,
  type UpdateAutomationInput,
} from "@automon/contracts";
import {
  automationEnvironments,
  automationTags,
  automations,
  environments,
  incidents,
  organizationMemberships,
  runs,
  tags,
  teams,
  user,
  type Database,
  type OrganizationRole,
} from "@automon/database";
import { badRequest, conflict, forbidden, notFound } from "../errors.js";
import { calculateSuccessRate, overdueSeconds, successRateWindowStart } from "../ops/stats.js";
import {
  assertValidGracePeriod,
  formatInterval,
  initialHealthState,
  intervalToSeconds,
  isValidIanaTimezone,
  normalizeSlug,
  normalizeTagName,
  tagSlugFromName,
} from "../validation.js";

export type Actor = {
  userId: string;
  organizationId: string;
  role: OrganizationRole;
};

type Db = Database["db"];

function assertCanView(actor: Actor) {
  if (!canViewAutomations(actor.role)) {
    throw forbidden();
  }
}

function assertCanCreate(actor: Actor) {
  if (!canCreateAutomation(actor.role)) {
    throw forbidden("Viewer cannot create automations");
  }
}

async function assertMemberInOrg(db: Db, organizationId: string, userId: string) {
  const membership = await db.query.organizationMemberships.findFirst({
    where: and(
      eq(organizationMemberships.organizationId, organizationId),
      eq(organizationMemberships.userId, userId),
    ),
  });
  if (!membership) {
    throw badRequest("Primary owner must belong to the organization");
  }
}

async function assertEnvironmentInOrg(db: Db, organizationId: string, environmentId: string) {
  const environment = await db.query.environments.findFirst({
    where: and(eq(environments.id, environmentId), eq(environments.organizationId, organizationId)),
  });
  if (!environment) {
    throw notFound("Environment not found");
  }
  return environment;
}

async function assertTeamInOrg(db: Db, organizationId: string, teamId: string | null | undefined) {
  if (!teamId) {
    return null;
  }
  const team = await db.query.teams.findFirst({
    where: and(eq(teams.id, teamId), eq(teams.organizationId, organizationId)),
  });
  if (!team) {
    throw notFound("Team not found");
  }
  return team;
}

async function ensureTags(db: Db, organizationId: string, tagNames: string[]) {
  const normalized = [...new Set(tagNames.map(normalizeTagName).filter(Boolean))];
  const result: { id: string; name: string; slug: string }[] = [];

  for (const name of normalized) {
    const slug = tagSlugFromName(name);
    if (!slug) {
      throw badRequest(`Invalid tag name: ${name}`);
    }
    const existing = await db.query.tags.findFirst({
      where: and(eq(tags.organizationId, organizationId), eq(tags.slug, slug)),
    });
    if (existing) {
      result.push({ id: existing.id, name: existing.name, slug: existing.slug });
      continue;
    }
    const [created] = await db.insert(tags).values({ organizationId, name, slug }).returning();
    if (!created) {
      throw badRequest("Failed to create tag");
    }
    result.push({ id: created.id, name: created.name, slug: created.slug });
  }

  return result;
}

function mapDetails(
  row: {
    automation: typeof automations.$inferSelect;
    environment: typeof environments.$inferSelect;
    automationEnvironment: typeof automationEnvironments.$inferSelect;
    owner: { id: string; name: string; email: string };
    team: { id: string; name: string; slug: string } | null;
    tagRows: { id: string; name: string; slug: string }[];
  },
  latestRun?: { status: "success" | "warning" | "failure"; message: string } | null,
): AutomationDetails {
  const initial = initialHealthState();
  const waiting =
    row.automationEnvironment.firstReportAt === null &&
    row.automationEnvironment.currentHealth === "unknown";
  const latestReportAt = row.automationEnvironment.lastReportAt?.toISOString() ?? null;

  return {
    id: row.automation.id,
    name: row.automation.name,
    slug: row.automation.slug,
    description: row.automation.description,
    category: row.automation.category,
    enabled: row.automation.enabled,
    monitoringEnabled: row.automationEnvironment.monitoringEnabled,
    currentHealth: row.automationEnvironment.currentHealth,
    environment: {
      id: row.environment.id,
      name: row.environment.name,
      slug: row.environment.slug,
      isProduction: row.environment.isProduction,
    },
    primaryOwner: row.owner,
    team: row.team,
    tags: row.tagRows,
    intervalSeconds: row.automationEnvironment.intervalSeconds,
    gracePeriodSeconds: row.automationEnvironment.gracePeriodSeconds,
    latestReportLabel: latestReportAt ?? "Never",
    latestReportStatus: latestRun?.status ?? null,
    latestReportAt,
    nextExpectedAt: row.automationEnvironment.nextExpectedAt?.toISOString() ?? null,
    missingAt: row.automationEnvironment.missingAt?.toISOString() ?? null,
    overdueSeconds: null,
    waitingForFirstReport: waiting,
    successRate: null,
    warningRate: null,
    runCount: 0,
    averageDurationMs: null,
    activeIncident: null,
    sourceType: null,
    timezone: row.automationEnvironment.timezone,
    monitoringStartsAt: row.automationEnvironment.monitoringStartsAt?.toISOString() ?? null,
    maxRuntimeSeconds: row.automationEnvironment.maxRuntimeSeconds,
    firstReportAt: row.automationEnvironment.firstReportAt?.toISOString() ?? null,
    lastSuccessAt: row.automationEnvironment.lastSuccessAt?.toISOString() ?? null,
    lastWarningAt: row.automationEnvironment.lastWarningAt?.toISOString() ?? null,
    lastFailureAt: row.automationEnvironment.lastFailureAt?.toISOString() ?? null,
    statusMessage: waiting ? initial.statusMessage : row.automationEnvironment.currentHealth,
    nextExpectedLabel: waiting
      ? initial.nextExpectedLabel
      : (row.automationEnvironment.nextExpectedAt?.toISOString() ?? "—"),
    latestReportMessage: latestRun?.message ?? null,
    lastEffectiveRunId: row.automationEnvironment.lastEffectiveRunId,
    automationEnvironmentId: row.automationEnvironment.id,
  };
}
export async function listEnvironments(db: Db, actor: Actor) {
  assertCanView(actor);
  return db.query.environments.findMany({
    where: eq(environments.organizationId, actor.organizationId),
    orderBy: [asc(environments.name)],
  });
}

export async function listTeams(db: Db, actor: Actor) {
  assertCanView(actor);
  return db.query.teams.findMany({
    where: eq(teams.organizationId, actor.organizationId),
    orderBy: [asc(teams.name)],
  });
}

export async function listTags(db: Db, actor: Actor) {
  assertCanView(actor);
  return db.query.tags.findMany({
    where: eq(tags.organizationId, actor.organizationId),
    orderBy: [asc(tags.name)],
  });
}

export async function createTag(db: Db, actor: Actor, name: string) {
  assertCanCreate(actor);
  const [tag] = await ensureTags(db, actor.organizationId, [name]);
  if (!tag) {
    throw badRequest("Invalid tag name");
  }
  return tag;
}

export async function listEligibleOwners(db: Db, actor: Actor) {
  assertCanView(actor);
  const memberships = await db.query.organizationMemberships.findMany({
    where: eq(organizationMemberships.organizationId, actor.organizationId),
    with: { user: true },
  });
  return memberships
    .map((membership) => ({
      id: membership.user.id,
      name: membership.user.name,
      email: membership.user.email,
      role: membership.role,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createAutomation(
  db: Db,
  actor: Actor,
  input: CreateAutomationInput,
): Promise<AutomationDetails> {
  assertCanCreate(actor);

  const slug = normalizeSlug(input.slug);
  if (!slug) {
    throw badRequest("Invalid slug");
  }
  if (!isValidIanaTimezone(input.timezone)) {
    throw badRequest("Invalid timezone");
  }
  assertValidGracePeriod(input.gracePeriodSeconds);
  const intervalSeconds = intervalToSeconds(input.intervalValue, input.intervalUnit);

  await assertMemberInOrg(db, actor.organizationId, input.primaryOwnerId);
  const environment = await assertEnvironmentInOrg(db, actor.organizationId, input.environmentId);
  const team = await assertTeamInOrg(db, actor.organizationId, input.teamId);

  const existingSlug = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, slug),
      isNull(automations.deletedAt),
    ),
  });
  if (existingSlug) {
    throw conflict("An automation with this slug already exists");
  }

  const initial = initialHealthState();
  const monitoringStartsAt = input.monitoringStartsAt ? new Date(input.monitoringStartsAt) : null;

  return db.transaction(async (tx) => {
    const [automation] = await tx
      .insert(automations)
      .values({
        organizationId: actor.organizationId,
        name: input.name.trim(),
        slug,
        description: input.description ?? "",
        category: input.category,
        teamId: team?.id ?? null,
        primaryOwnerId: input.primaryOwnerId,
        enabled: input.enabled,
      })
      .returning();

    if (!automation) {
      throw badRequest("Failed to create automation");
    }

    const [automationEnvironment] = await tx
      .insert(automationEnvironments)
      .values({
        organizationId: actor.organizationId,
        automationId: automation.id,
        environmentId: environment.id,
        monitoringEnabled: input.monitoringEnabled,
        scheduleType: "interval",
        intervalSeconds,
        gracePeriodSeconds: input.gracePeriodSeconds,
        timezone: input.timezone,
        maxRuntimeSeconds: input.maxRuntimeSeconds ?? null,
        monitoringStartsAt,
        firstReportAt: null,
        currentHealth: initial.currentHealth,
        nextExpectedAt: null,
        missingAt: null,
      })
      .returning();

    if (!automationEnvironment) {
      throw badRequest("Failed to create automation environment");
    }

    // Tags are resolved after parent rows so invalid tags roll back the whole create.
    const ensuredTags = await ensureTags(tx as unknown as Db, actor.organizationId, input.tags);
    if (ensuredTags.length > 0) {
      await tx.insert(automationTags).values(
        ensuredTags.map((tag) => ({
          organizationId: actor.organizationId,
          automationId: automation.id,
          tagId: tag.id,
        })),
      );
    }

    const owner = await tx.query.user.findFirst({ where: eq(user.id, input.primaryOwnerId) });
    if (!owner) {
      throw badRequest("Primary owner not found");
    }

    return mapDetails({
      automation,
      environment,
      automationEnvironment,
      owner: { id: owner.id, name: owner.name, email: owner.email },
      team: team ? { id: team.id, name: team.name, slug: team.slug } : null,
      tagRows: ensuredTags,
    });
  });
}

export async function getAutomationBySlug(
  db: Db,
  actor: Actor,
  slug: string,
): Promise<AutomationDetails> {
  assertCanView(actor);
  const automation = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, slug),
      isNull(automations.deletedAt),
    ),
    with: {
      primaryOwner: true,
      team: true,
      environments: {
        with: { environment: true },
      },
      tags: {
        with: { tag: true },
      },
    },
  });

  if (!automation || automation.environments.length === 0) {
    throw notFound("Automation not found");
  }

  const automationEnvironment = automation.environments[0]!;
  let latestRun: { status: "success" | "warning" | "failure"; message: string } | null = null;
  if (automationEnvironment.lastEffectiveRunId) {
    const run = await db.query.runs.findFirst({
      where: and(
        eq(runs.id, automationEnvironment.lastEffectiveRunId),
        eq(runs.organizationId, actor.organizationId),
      ),
    });
    if (run) {
      latestRun = { status: run.status, message: run.message };
    }
  }

  return mapDetails(
    {
      automation,
      environment: automationEnvironment.environment,
      automationEnvironment,
      owner: {
        id: automation.primaryOwner.id,
        name: automation.primaryOwner.name,
        email: automation.primaryOwner.email,
      },
      team: automation.team
        ? { id: automation.team.id, name: automation.team.name, slug: automation.team.slug }
        : null,
      tagRows: automation.tags.map((row) => ({
        id: row.tag.id,
        name: row.tag.name,
        slug: row.tag.slug,
      })),
    },
    latestRun,
  );
}

export async function listAutomations(
  db: Db,
  actor: Actor,
  rawQuery: Partial<ListAutomationsQuery> & Record<string, unknown> = {},
  now = new Date(),
): Promise<{ items: AutomationListItem[]; total: number; page: number; pageSize: number }> {
  assertCanView(actor);
  const query = listAutomationsQuerySchema.parse(rawQuery);

  const filters = [
    eq(automations.organizationId, actor.organizationId),
    isNull(automations.deletedAt),
    eq(automationEnvironments.organizationId, actor.organizationId),
  ];

  const quick = query.quick ?? "all";
  if (quick === "attention") {
    filters.push(
      inArray(automationEnvironments.currentHealth, ["missing", "failing", "delayed", "warning"]),
    );
  } else if (
    quick === "missing" ||
    quick === "failing" ||
    quick === "delayed" ||
    quick === "warning" ||
    quick === "healthy" ||
    quick === "disabled" ||
    quick === "maintenance"
  ) {
    filters.push(eq(automationEnvironments.currentHealth, quick));
  } else if (quick === "mine") {
    filters.push(eq(automations.primaryOwnerId, actor.userId));
  } else if (quick === "production") {
    filters.push(eq(environments.isProduction, true));
  }

  if (query.health) {
    filters.push(eq(automationEnvironments.currentHealth, query.health));
  }
  if (query.category) {
    filters.push(eq(automations.category, query.category));
  }
  if (query.enabled !== undefined) {
    filters.push(eq(automations.enabled, query.enabled));
  }
  if (query.environmentId) {
    filters.push(eq(automationEnvironments.environmentId, query.environmentId));
  }
  if (query.ownerId) {
    filters.push(eq(automations.primaryOwnerId, query.ownerId));
  }
  if (query.teamId) {
    filters.push(eq(automations.teamId, query.teamId));
  }
  if (query.reportAgeHours) {
    const cutoff = new Date(now.getTime() - query.reportAgeHours * 60 * 60 * 1000);
    filters.push(gte(automationEnvironments.lastReportAt, cutoff));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    filters.push(
      or(
        ilike(automations.name, pattern),
        ilike(automations.description, pattern),
        sql`${automations.category}::text ilike ${pattern}`,
        ilike(user.name, pattern),
        ilike(user.email, pattern),
      )!,
    );
  }

  if (query.tag) {
    const tagSlug = tagSlugFromName(query.tag);
    const tag = await db.query.tags.findFirst({
      where: and(eq(tags.organizationId, actor.organizationId), eq(tags.slug, tagSlug)),
    });
    if (!tag) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    const links = await db.query.automationTags.findMany({
      where: and(
        eq(automationTags.organizationId, actor.organizationId),
        eq(automationTags.tagId, tag.id),
      ),
    });
    const automationIdsForTag = links.map((link) => link.automationId);
    if (automationIdsForTag.length === 0) {
      return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
    }
    filters.push(inArray(automations.id, automationIdsForTag));
  }

  if (query.activeIncident === true) {
    filters.push(
      sql`exists (
        select 1 from incidents i
        where i.automation_environment_id = ${automationEnvironments.id}
          and i.organization_id = ${actor.organizationId}
          and i.status in ('open','acknowledged','investigating','monitoring')
      )`,
    );
  } else if (query.activeIncident === false) {
    filters.push(
      sql`not exists (
        select 1 from incidents i
        where i.automation_environment_id = ${automationEnvironments.id}
          and i.organization_id = ${actor.organizationId}
          and i.status in ('open','acknowledged','investigating','monitoring')
      )`,
    );
  }

  const whereClause = and(...filters);

  const attentionOrder = sql`case ${automationEnvironments.currentHealth}
    when 'missing' then 0 when 'failing' then 1 when 'delayed' then 2
    when 'warning' then 3 when 'stuck' then 4 when 'running' then 5
    when 'unknown' then 6 when 'healthy' then 7 when 'maintenance' then 8
    else 9 end`;

  let orderBy;
  switch (query.sort) {
    case "name_desc":
      orderBy = [desc(automations.name)];
      break;
    case "name_asc":
      orderBy = [asc(automations.name)];
      break;
    case "latest_report":
      orderBy = [desc(automationEnvironments.lastReportAt)];
      break;
    case "oldest_report":
      orderBy = [asc(automationEnvironments.lastReportAt)];
      break;
    case "most_overdue":
      orderBy = [asc(automationEnvironments.missingAt), asc(automationEnvironments.nextExpectedAt)];
      break;
    case "next_expected":
      orderBy = [asc(automationEnvironments.nextExpectedAt)];
      break;
    case "failing_first":
      orderBy = [
        sql`case when ${automationEnvironments.currentHealth} = 'failing' then 0 else 1 end`,
        desc(automationEnvironments.lastReportAt),
      ];
      break;
    case "missing_first":
      orderBy = [
        sql`case when ${automationEnvironments.currentHealth} = 'missing' then 0 else 1 end`,
        desc(automationEnvironments.lastReportAt),
      ];
      break;
    case "warning_first":
      orderBy = [
        sql`case when ${automationEnvironments.currentHealth} = 'warning' then 0 else 1 end`,
        desc(automationEnvironments.lastReportAt),
      ];
      break;
    case "lowest_success_rate":
    case "longest_avg_duration":
    case "attention":
    default:
      orderBy = [attentionOrder, desc(automationEnvironments.lastReportAt)];
      break;
  }

  const [totalRow] = await db
    .select({ value: count() })
    .from(automations)
    .innerJoin(automationEnvironments, eq(automationEnvironments.automationId, automations.id))
    .innerJoin(environments, eq(environments.id, automationEnvironments.environmentId))
    .innerJoin(user, eq(user.id, automations.primaryOwnerId))
    .where(whereClause);

  const total = totalRow?.value ?? 0;
  const offset = (query.page - 1) * query.pageSize;

  const rows = await db
    .select({
      automation: automations,
      automationEnvironment: automationEnvironments,
      environment: environments,
      owner: user,
      team: teams,
    })
    .from(automations)
    .innerJoin(automationEnvironments, eq(automationEnvironments.automationId, automations.id))
    .innerJoin(environments, eq(environments.id, automationEnvironments.environmentId))
    .innerJoin(user, eq(user.id, automations.primaryOwnerId))
    .leftJoin(teams, eq(teams.id, automations.teamId))
    .where(whereClause)
    .orderBy(...orderBy)
    .limit(query.pageSize)
    .offset(offset);

  const ids = rows.map((row) => row.automation.id);
  const aeIds = rows.map((row) => row.automationEnvironment.id);

  const tagLinks =
    ids.length === 0
      ? []
      : await db.query.automationTags.findMany({
          where: and(
            eq(automationTags.organizationId, actor.organizationId),
            inArray(automationTags.automationId, ids),
          ),
          with: { tag: true },
        });
  const tagsByAutomation = new Map<string, { id: string; name: string; slug: string }[]>();
  for (const link of tagLinks) {
    const list = tagsByAutomation.get(link.automationId) ?? [];
    list.push({ id: link.tag.id, name: link.tag.name, slug: link.tag.slug });
    tagsByAutomation.set(link.automationId, list);
  }

  const windowStart = successRateWindowStart(now);
  const statsRows =
    aeIds.length === 0
      ? []
      : await db
          .select({
            automationEnvironmentId: runs.automationEnvironmentId,
            status: runs.status,
            value: count(),
            avgDuration: sql<number>`avg(${runs.durationMs})`,
          })
          .from(runs)
          .where(
            and(
              eq(runs.organizationId, actor.organizationId),
              inArray(runs.automationEnvironmentId, aeIds),
              gte(runs.receivedAt, windowStart),
            ),
          )
          .groupBy(runs.automationEnvironmentId, runs.status);

  const statsByAe = new Map<
    string,
    { success: number; warning: number; failure: number; avgDurationMs: number | null }
  >();
  for (const row of statsRows) {
    const current = statsByAe.get(row.automationEnvironmentId) ?? {
      success: 0,
      warning: 0,
      failure: 0,
      avgDurationMs: null,
    };
    if (row.status === "success") current.success = Number(row.value);
    if (row.status === "warning") current.warning = Number(row.value);
    if (row.status === "failure") current.failure = Number(row.value);
    if (row.avgDuration != null) {
      current.avgDurationMs = Number(row.avgDuration);
    }
    statsByAe.set(row.automationEnvironmentId, current);
  }

  const activeIncidentRows =
    aeIds.length === 0
      ? []
      : await db.query.incidents.findMany({
          where: and(
            eq(incidents.organizationId, actor.organizationId),
            inArray(incidents.automationEnvironmentId, aeIds),
            inArray(incidents.status, ["open", "acknowledged", "investigating", "monitoring"]),
          ),
        });
  const incidentByAe = new Map(activeIncidentRows.map((i) => [i.automationEnvironmentId, i]));

  const latestRunIds = rows
    .map((r) => r.automationEnvironment.lastEffectiveRunId)
    .filter((id): id is string => Boolean(id));
  const latestRuns =
    latestRunIds.length === 0
      ? []
      : await db.query.runs.findMany({
          where: inArray(runs.id, latestRunIds),
        });
  const latestById = new Map(latestRuns.map((r) => [r.id, r]));

  // Optional post-filter for latestStatus using enriched latest run.
  let workingRows = rows;
  if (query.latestStatus) {
    workingRows = rows.filter((row) => {
      const run = row.automationEnvironment.lastEffectiveRunId
        ? latestById.get(row.automationEnvironment.lastEffectiveRunId)
        : null;
      return run?.status === query.latestStatus;
    });
  }

  let items: AutomationListItem[] = workingRows.map((row) => {
    const latest = row.automationEnvironment.lastEffectiveRunId
      ? latestById.get(row.automationEnvironment.lastEffectiveRunId)
      : null;
    const details = mapDetails(
      {
        automation: row.automation,
        environment: row.environment,
        automationEnvironment: row.automationEnvironment,
        owner: {
          id: row.owner.id,
          name: row.owner.name,
          email: row.owner.email,
        },
        team: row.team ? { id: row.team.id, name: row.team.name, slug: row.team.slug } : null,
        tagRows: tagsByAutomation.get(row.automation.id) ?? [],
      },
      latest ? { status: latest.status, message: latest.message ?? "" } : null,
    );
    const stats = statsByAe.get(row.automationEnvironment.id) ?? {
      success: 0,
      warning: 0,
      failure: 0,
      avgDurationMs: null,
    };
    const rates = calculateSuccessRate(stats);
    const incident = incidentByAe.get(row.automationEnvironment.id) ?? null;
    const source = (latest?.source ?? null) as Record<string, unknown> | null;

    return {
      id: details.id,
      automationEnvironmentId: details.automationEnvironmentId,
      name: details.name,
      slug: details.slug,
      description: details.description,
      category: details.category,
      enabled: details.enabled,
      monitoringEnabled: details.monitoringEnabled,
      currentHealth: details.currentHealth,
      environment: details.environment,
      primaryOwner: details.primaryOwner,
      team: details.team,
      tags: details.tags,
      intervalSeconds: details.intervalSeconds,
      gracePeriodSeconds: details.gracePeriodSeconds,
      latestReportLabel: details.latestReportLabel,
      latestReportStatus: details.latestReportStatus,
      latestReportAt: details.latestReportAt,
      nextExpectedAt: details.nextExpectedAt,
      missingAt: details.missingAt,
      overdueSeconds: overdueSeconds(
        now,
        details.currentHealth,
        row.automationEnvironment.nextExpectedAt,
        row.automationEnvironment.missingAt,
      ),
      waitingForFirstReport: details.waitingForFirstReport,
      successRate: rates.successRate,
      warningRate: rates.warningRate,
      runCount: rates.runCount,
      averageDurationMs: stats.avgDurationMs,
      activeIncident: incident
        ? {
            id: incident.id,
            incidentType: incident.incidentType,
            status: incident.status,
            openedAt: incident.openedAt.toISOString(),
          }
        : null,
      sourceType: source?.type ? String(source.type) : null,
    };
  });

  if (query.sort === "lowest_success_rate") {
    items = [...items].sort((a, b) => (a.successRate ?? 2) - (b.successRate ?? 2));
  } else if (query.sort === "longest_avg_duration") {
    items = [...items].sort((a, b) => (b.averageDurationMs ?? -1) - (a.averageDurationMs ?? -1));
  }

  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function updateAutomation(
  db: Db,
  actor: Actor,
  slug: string,
  input: UpdateAutomationInput,
): Promise<AutomationDetails> {
  const existing = await getAutomationBySlug(db, actor, slug);
  if (!canEditAutomation(actor.role, existing.primaryOwner.id, actor.userId)) {
    throw forbidden("Not allowed to edit this automation");
  }

  const nextSlug = input.slug ? normalizeSlug(input.slug) : existing.slug;
  if (input.slug && !nextSlug) {
    throw badRequest("Invalid slug");
  }
  if (input.timezone && !isValidIanaTimezone(input.timezone)) {
    throw badRequest("Invalid timezone");
  }
  if (input.gracePeriodSeconds !== undefined) {
    assertValidGracePeriod(input.gracePeriodSeconds);
  }

  if (input.primaryOwnerId) {
    await assertMemberInOrg(db, actor.organizationId, input.primaryOwnerId);
  }
  if (input.environmentId) {
    await assertEnvironmentInOrg(db, actor.organizationId, input.environmentId);
  }
  if (input.teamId !== undefined) {
    await assertTeamInOrg(db, actor.organizationId, input.teamId);
  }

  if (nextSlug !== existing.slug) {
    const clash = await db.query.automations.findFirst({
      where: and(
        eq(automations.organizationId, actor.organizationId),
        eq(automations.slug, nextSlug),
        isNull(automations.deletedAt),
      ),
    });
    if (clash) {
      throw conflict("An automation with this slug already exists");
    }
  }

  const intervalSeconds =
    input.intervalValue !== undefined && input.intervalUnit !== undefined
      ? intervalToSeconds(input.intervalValue, input.intervalUnit)
      : undefined;

  await db.transaction(async (tx) => {
    await tx
      .update(automations)
      .set({
        name: input.name?.trim() ?? existing.name,
        slug: nextSlug,
        description: input.description ?? existing.description,
        category: input.category ?? existing.category,
        teamId: input.teamId === undefined ? (existing.team?.id ?? null) : input.teamId,
        primaryOwnerId: input.primaryOwnerId ?? existing.primaryOwner.id,
        enabled: input.enabled ?? existing.enabled,
        updatedAt: new Date(),
      })
      .where(
        and(eq(automations.id, existing.id), eq(automations.organizationId, actor.organizationId)),
      );

    const autoEnv = await tx.query.automationEnvironments.findFirst({
      where: and(
        eq(automationEnvironments.automationId, existing.id),
        eq(automationEnvironments.organizationId, actor.organizationId),
      ),
    });
    if (!autoEnv) {
      throw notFound("Automation environment not found");
    }

    await tx
      .update(automationEnvironments)
      .set({
        environmentId: input.environmentId ?? autoEnv.environmentId,
        monitoringEnabled: input.monitoringEnabled ?? autoEnv.monitoringEnabled,
        intervalSeconds: intervalSeconds ?? autoEnv.intervalSeconds,
        gracePeriodSeconds: input.gracePeriodSeconds ?? autoEnv.gracePeriodSeconds,
        timezone: input.timezone ?? autoEnv.timezone,
        maxRuntimeSeconds:
          input.maxRuntimeSeconds === undefined
            ? autoEnv.maxRuntimeSeconds
            : input.maxRuntimeSeconds,
        monitoringStartsAt:
          input.monitoringStartsAt === undefined
            ? autoEnv.monitoringStartsAt
            : input.monitoringStartsAt
              ? new Date(input.monitoringStartsAt)
              : null,
        updatedAt: new Date(),
        version: sql`${automationEnvironments.version} + 1`,
      })
      .where(eq(automationEnvironments.id, autoEnv.id));

    if (input.tags) {
      const ensuredTags = await ensureTags(tx as unknown as Db, actor.organizationId, input.tags);
      await tx
        .delete(automationTags)
        .where(
          and(
            eq(automationTags.organizationId, actor.organizationId),
            eq(automationTags.automationId, existing.id),
          ),
        );
      if (ensuredTags.length > 0) {
        await tx.insert(automationTags).values(
          ensuredTags.map((tag) => ({
            organizationId: actor.organizationId,
            automationId: existing.id,
            tagId: tag.id,
          })),
        );
      }
    }
  });

  return getAutomationBySlug(db, actor, nextSlug);
}

export async function setAutomationEnabled(
  db: Db,
  actor: Actor,
  slug: string,
  enabled: boolean,
): Promise<AutomationDetails> {
  return updateAutomation(db, actor, slug, { enabled });
}

export async function softDeleteAutomation(db: Db, actor: Actor, slug: string): Promise<void> {
  const existing = await getAutomationBySlug(db, actor, slug);
  if (!canEditAutomation(actor.role, existing.primaryOwner.id, actor.userId)) {
    throw forbidden("Not allowed to delete this automation");
  }
  await db
    .update(automations)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(automations.id, existing.id), eq(automations.organizationId, actor.organizationId)),
    );
}

export function describeSchedule(intervalSeconds: number, gracePeriodSeconds: number): string {
  return `Every ${formatInterval(intervalSeconds)}, grace ${formatInterval(Math.max(gracePeriodSeconds, 0))}`;
}
