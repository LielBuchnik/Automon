import { and, asc, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { ListRunsQuery } from "@automon/contracts";
import { canViewAutomations } from "@automon/auth";
import { automationEnvironments, automations, runs, type Database } from "@automon/database";
import type { Actor } from "../automations/service.js";
import { forbidden, notFound } from "../errors.js";
import { transformMetricSeries } from "./stats.js";

type Db = Database["db"];

function assertCanView(actor: Actor) {
  if (!canViewAutomations(actor.role)) throw forbidden();
}

export async function listRunsForAutomation(
  db: Db,
  actor: Actor,
  slug: string,
  query: ListRunsQuery,
) {
  assertCanView(actor);
  const automation = await db.query.automations.findFirst({
    where: and(
      eq(automations.organizationId, actor.organizationId),
      eq(automations.slug, slug),
      isNull(automations.deletedAt),
    ),
  });
  if (!automation) throw notFound("Automation not found");

  const autoEnv = await db.query.automationEnvironments.findFirst({
    where: and(
      eq(automationEnvironments.organizationId, actor.organizationId),
      eq(automationEnvironments.automationId, automation.id),
    ),
  });
  if (!autoEnv) throw notFound("Automation environment not found");

  const orderBy =
    query.sort === "oldest"
      ? sql`r.received_at asc`
      : query.sort === "longest_duration"
        ? sql`r.duration_ms desc nulls last, r.received_at desc`
        : query.sort === "shortest_duration"
          ? sql`r.duration_ms asc nulls last, r.received_at desc`
          : query.sort === "errors_first"
            ? sql`errors_count desc, r.received_at desc`
            : sql`r.received_at desc`;

  const offset = (query.page - 1) * query.pageSize;
  const result = await db.execute(sql`
    select
      r.id,
      r.received_at,
      r.status,
      r.severity,
      r.message,
      r.duration_ms,
      r.external_run_id,
      r.source,
      (select count(*)::int from run_errors re where re.run_id = r.id) as errors_count,
      (select count(*)::int from run_warnings rw where rw.run_id = r.id) as warnings_count,
      (select count(*)::int from run_metrics rm where rm.run_id = r.id) as metrics_count,
      (select count(*)::int from run_artifacts ra where ra.run_id = r.id) as artifacts_count,
      count(*) over()::int as total_count
    from runs r
    where r.organization_id = ${actor.organizationId}
      and r.automation_environment_id = ${autoEnv.id}
      ${query.status ? sql`and r.status = ${query.status}` : sql``}
      ${query.severity ? sql`and r.severity = ${query.severity}` : sql``}
      ${query.from ? sql`and r.received_at >= ${query.from}::timestamptz` : sql``}
      ${query.to ? sql`and r.received_at <= ${query.to}::timestamptz` : sql``}
      ${
        query.externalRunId ? sql`and r.external_run_id ilike ${`%${query.externalRunId}%`}` : sql``
      }
      ${query.sourceType ? sql`and r.source->>'type' = ${query.sourceType}` : sql``}
      ${query.hasErrors === true ? sql`and exists (select 1 from run_errors re where re.run_id = r.id)` : sql``}
      ${query.hasErrors === false ? sql`and not exists (select 1 from run_errors re where re.run_id = r.id)` : sql``}
      ${query.hasWarnings === true ? sql`and exists (select 1 from run_warnings rw where rw.run_id = r.id)` : sql``}
      ${query.hasWarnings === false ? sql`and not exists (select 1 from run_warnings rw where rw.run_id = r.id)` : sql``}
    order by ${orderBy}
    limit ${query.pageSize}
    offset ${offset}
  `);

  const rows = Array.isArray(result)
    ? (result as Record<string, unknown>[])
    : (((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[]);
  const total = rows.length ? Number(rows[0]!.total_count ?? 0) : 0;

  const items = rows.map((run) => {
    const source = (run.source ?? null) as Record<string, unknown> | null;
    return {
      id: String(run.id),
      receivedAt: new Date(String(run.received_at)).toISOString(),
      status: String(run.status) as "success" | "warning" | "failure",
      severity: run.severity ? String(run.severity) : null,
      message: run.message ? String(run.message) : null,
      durationMs:
        run.duration_ms === null || run.duration_ms === undefined ? null : Number(run.duration_ms),
      externalRunId: run.external_run_id ? String(run.external_run_id) : null,
      sourceType: source?.type ? String(source.type) : null,
      errorsCount: Number(run.errors_count ?? 0),
      warningsCount: Number(run.warnings_count ?? 0),
      metricsCount: Number(run.metrics_count ?? 0),
      artifactsCount: Number(run.artifacts_count ?? 0),
    };
  });

  return { items, total, page: query.page, pageSize: query.pageSize };
}

export async function getMetricNames(db: Db, actor: Actor, automationEnvironmentId: string) {
  assertCanView(actor);
  const result = await db.execute(sql`
    select distinct rm.name
    from run_metrics rm
    inner join runs r on r.id = rm.run_id
    where r.organization_id = ${actor.organizationId}
      and r.automation_environment_id = ${automationEnvironmentId}
      and rm.numeric_value is not null
    order by rm.name
  `);
  const rows = Array.isArray(result)
    ? result
    : ((result as { rows?: { name: string }[] }).rows ?? []);
  return rows.map((r) => String((r as { name: string }).name));
}

export async function getMetricSeries(
  db: Db,
  actor: Actor,
  args: {
    automationEnvironmentId: string;
    metricName: string;
    from: Date;
    to: Date;
  },
) {
  assertCanView(actor);
  const result = await db.execute(sql`
    select rm.numeric_value, rm.unit, r.received_at
    from run_metrics rm
    inner join runs r on r.id = rm.run_id
    where r.organization_id = ${actor.organizationId}
      and r.automation_environment_id = ${args.automationEnvironmentId}
      and rm.name = ${args.metricName}
      and rm.numeric_value is not null
      and r.received_at >= ${args.from.toISOString()}::timestamptz
      and r.received_at <= ${args.to.toISOString()}::timestamptz
    order by r.received_at asc
  `);
  const rows = Array.isArray(result)
    ? (result as Record<string, unknown>[])
    : (((result as { rows?: Record<string, unknown>[] }).rows ?? []) as Record<string, unknown>[]);

  const series = transformMetricSeries(
    rows.map((row) => ({
      at: new Date(String(row.received_at)),
      value: Number(row.numeric_value),
      unit: row.unit ? String(row.unit) : null,
    })),
  );

  return {
    metricName: args.metricName,
    ...series,
  };
}

export async function getAdjacentRuns(db: Db, actor: Actor, runId: string) {
  assertCanView(actor);
  const run = await db.query.runs.findFirst({
    where: and(eq(runs.id, runId), eq(runs.organizationId, actor.organizationId)),
  });
  if (!run) throw notFound("Run not found");

  const [previous] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(
      and(
        eq(runs.automationEnvironmentId, run.automationEnvironmentId),
        lt(runs.receivedAt, run.receivedAt),
      ),
    )
    .orderBy(desc(runs.receivedAt))
    .limit(1);

  const [next] = await db
    .select({ id: runs.id })
    .from(runs)
    .where(
      and(
        eq(runs.automationEnvironmentId, run.automationEnvironmentId),
        gt(runs.receivedAt, run.receivedAt),
      ),
    )
    .orderBy(asc(runs.receivedAt))
    .limit(1);

  return { previousId: previous?.id ?? null, nextId: next?.id ?? null };
}
